"""
Diagnostics & Probable Allocation Engine for Partial Timetables
===============================================================

Analyzes schedules with status='PARTIAL' to identify:
1. Unallocated or partially allocated courses (Core, Lab, Project, Electives)
2. Root-cause reasons behind each unallocation
3. Available faculty (<100% cap) and available rooms
4. Most probable valid slot-by-slot allocation plan
5. Classes currently missing an assigned room (TBA) and free rooms for them
"""

from collections import defaultdict
from django.db import transaction

from core.models import (
    Schedule,
    ScheduleEntry,
    Section,
    Course,
    Teacher,
    Room,
    TimeSlot,
    TeacherCourseMapping,
    ConflictLog,
)

INTERVAL_AFTER_SLOT = 2
LUNCH_AFTER_SLOT = 5


def _teacher_strict_cap(teacher):
    if teacher.max_hours_per_week <= 1:
        return 0
    return min(teacher.max_hours_per_week - 1, 40)


def _check_continuous_hours(busy_slots_on_day, candidate_slots, max_hours=4):
    slots = sorted(set(busy_slots_on_day) | set(candidate_slots))
    if not slots:
        return True
    run = 1
    best = 1
    for i in range(1, len(slots)):
        if slots[i] == slots[i - 1] + 1:
            run += 1
            best = max(best, run)
        else:
            run = 1
    return best <= max_hours


def _format_slot(ts):
    return {
        "slot_id": ts.slot_id,
        "day": ts.day,
        "slot_number": ts.slot_number,
        "start_time": ts.start_time.strftime("%H:%M"),
        "end_time": ts.end_time.strftime("%H:%M"),
        "label": f"{ts.day} Slot {ts.slot_number} ({ts.start_time.strftime('%H:%M')}-{ts.end_time.strftime('%H:%M')})",
    }


def _find_plan_for_teacher(
    teacher,
    section_free_by_day,
    teacher_busy_slots,
    teacher_busy_by_day,
    room_busy_slots,
    rooms_by_type,
    needed_lectures,
    needed_theory,
    needed_practicals,
    is_adm=False,
):
    """Attempt to construct a conflict-free slot+room plan for a given teacher."""
    plan = []
    used_slot_ids = set()
    temp_day_slots = defaultdict(list)
    for d, nums in teacher_busy_by_day.items():
        temp_day_slots[d] = list(nums)

    # 1. Place practicals as a contiguous non-break block if needed
    if needed_practicals > 0:
        placed_lab = False
        for day, day_slots in sorted(section_free_by_day.items()):
            # Find contiguous windows of length needed_practicals
            slot_by_num = {ts.slot_number: ts for ts in day_slots if ts.slot_id not in teacher_busy_slots}
            nums = sorted(slot_by_num.keys())
            for start_num in nums:
                window = []
                valid_seq = True
                for offset in range(needed_practicals):
                    num = start_num + offset
                    if num not in slot_by_num:
                        valid_seq = False
                        break
                    if offset < needed_practicals - 1 and num in (INTERVAL_AFTER_SLOT, LUNCH_AFTER_SLOT):
                        valid_seq = False
                        break
                    window.append(slot_by_num[num])
                if not valid_seq:
                    continue
                if not _check_continuous_hours(temp_day_slots[day], [w.slot_number for w in window]):
                    continue

                # Find a LAB room free for the entire window
                chosen_room = None
                for r in rooms_by_type.get("LAB", []):
                    if all((r.room_id, w.slot_id) not in room_busy_slots for w in window):
                        chosen_room = r
                        break
                if chosen_room:
                    for w in window:
                        used_slot_ids.add(w.slot_id)
                        temp_day_slots[day].append(w.slot_number)
                        plan.append({
                            **_format_slot(w),
                            "session_type": "PRACTICAL",
                            "room_id": chosen_room.room_id,
                            "block": chosen_room.block,
                            "room_type": chosen_room.room_type,
                        })
                    placed_lab = True
                    break
            if placed_lab:
                break
        if not placed_lab:
            return None

    # 2. Place single-hour lectures and tutorials across distinct days where possible
    singles = [("ADM" if is_adm else "LECTURE")] * needed_lectures + ["TUTORIAL"] * needed_theory
    used_days = set()
    for s_type in singles:
        placed_single = False
        # Prefer days without a session yet for this course
        ordered_days = sorted(
            section_free_by_day.keys(),
            key=lambda d: (1 if d in used_days else 0, len(temp_day_slots[d]), d),
        )
        for day in ordered_days:
            for ts in section_free_by_day[day]:
                if ts.slot_id in used_slot_ids or ts.slot_id in teacher_busy_slots:
                    continue
                if not _check_continuous_hours(temp_day_slots[day], [ts.slot_number]):
                    continue
                chosen_room = None
                for r in rooms_by_type.get("CLASSROOM", []):
                    if (r.room_id, ts.slot_id) not in room_busy_slots:
                        chosen_room = r
                        break
                if chosen_room:
                    used_slot_ids.add(ts.slot_id)
                    temp_day_slots[day].append(ts.slot_number)
                    used_days.add(day)
                    plan.append({
                        **_format_slot(ts),
                        "session_type": s_type,
                        "room_id": chosen_room.room_id,
                        "block": chosen_room.block,
                        "room_type": chosen_room.room_type,
                    })
                    placed_single = True
                    break
            if placed_single:
                break
        if not placed_single:
            return None

    return plan


def analyze_partial_schedule(schedule):
    """Compute missing courses, root-cause reasons, available faculty/rooms, and probable plans."""
    sections = list(
        (Section.objects.filter(year=schedule.year) if schedule.year else Section.objects.all())
        .order_by("year", "class_id")
    )
    all_timeslots = list(TimeSlot.objects.all().order_by("day", "slot_number"))
    all_rooms = list(Room.objects.all().order_by("room_type", "room_id"))
    all_teachers = list(Teacher.objects.all().order_by("teacher_id"))
    entries = list(
        ScheduleEntry.objects.filter(schedule=schedule)
        .select_related("section", "course", "teacher", "room", "timeslot")
    )

    rooms_by_type = defaultdict(list)
    for r in all_rooms:
        rooms_by_type[r.room_type].append(r)

    section_busy_slots = defaultdict(set)
    teacher_busy_slots = defaultdict(set)
    teacher_busy_by_day = defaultdict(lambda: defaultdict(list))
    room_busy_slots = set()
    placed_by_sec_course = defaultdict(lambda: defaultdict(set))

    for e in entries:
        section_busy_slots[e.section_id].add(e.timeslot_id)
        teacher_busy_slots[e.teacher_id].add(e.timeslot_id)
        teacher_busy_by_day[e.teacher_id][e.timeslot.day].append(e.timeslot.slot_number)
        if e.room_id:
            room_busy_slots.add((e.room_id, e.timeslot_id))
        placed_by_sec_course[(e.section_id, e.course_id)][e.session_type].add(e.timeslot_id)

    unallocated_courses = []
    total_missing_slots = 0

    for sec in sections:
        core_courses = Course.objects.filter(
            year=sec.year,
            semester=schedule.semester,
            is_elective=False,
        ).order_by("course_id")

        sec_free_slots = [ts for ts in all_timeslots if ts.slot_id not in section_busy_slots[sec.class_id]]
        sec_free_by_day = defaultdict(list)
        for ts in sec_free_slots:
            sec_free_by_day[ts.day].append(ts)

        for course in core_courses:
            is_project = "project phase" in course.course_name.lower()
            expected_l = 0 if is_project else course.lectures
            expected_t = 0 if is_project else course.theory
            expected_p = course.practicals
            expected_total = expected_l + expected_t + expected_p
            if expected_total == 0:
                continue

            by_type = placed_by_sec_course[(sec.class_id, course.course_id)]
            placed_all = set()
            for sset in by_type.values():
                placed_all.update(sset)
            placed_count = len(placed_all)

            if placed_count >= expected_total:
                continue

            placed_l = len(by_type.get("LECTURE", set())) + len(by_type.get("ADM", set()))
            placed_t = len(by_type.get("TUTORIAL", set()))
            placed_p = len(by_type.get("PRACTICAL", set()))

            missing_l = max(0, expected_l - placed_l)
            missing_t = max(0, expected_t - placed_t)
            missing_p = max(0, expected_p - placed_p)
            missing_total = expected_total - placed_count
            # Reconcile if session_type totals don't sum cleanly
            if missing_l + missing_t + missing_p != missing_total:
                missing_l = max(0, missing_total - missing_p - missing_t)

            total_missing_slots += missing_total

            # Candidate mapped teachers
            mappings = list(
                TeacherCourseMapping.objects.filter(course=course, section=sec).select_related("teacher")
            )
            if not mappings:
                mappings = list(
                    TeacherCourseMapping.objects.filter(course=course, section__isnull=True).select_related("teacher")
                )
            mapped_ids = {m.teacher_id for m in mappings}

            mapped_teachers = [t for t in all_teachers if t.teacher_id in mapped_ids]
            dept_teachers = [
                t for t in all_teachers
                if t.department == sec.department and t.teacher_id not in mapped_ids
            ]

            mapped_teachers.sort(key=lambda t: len(teacher_busy_slots[t.teacher_id]) / max(1, t.max_hours_per_week))
            dept_teachers.sort(key=lambda t: len(teacher_busy_slots[t.teacher_id]) / max(1, t.max_hours_per_week))

            available_faculty = []
            best_plan = None
            best_teacher = None

            mapped_with_cap = 0
            mapped_with_common_slots = 0

            for is_mapped, pool in [(True, mapped_teachers), (False, dept_teachers)]:
                for t in pool:
                    cur_hrs = len(teacher_busy_slots[t.teacher_id])
                    strict_cap = _teacher_strict_cap(t)
                    rem_cap = strict_cap - cur_hrs
                    if rem_cap < missing_total:
                        continue
                    if is_mapped:
                        mapped_with_cap += 1

                    common_slots = [ts for ts in sec_free_slots if ts.slot_id not in teacher_busy_slots[t.teacher_id]]
                    if len(common_slots) < missing_total:
                        continue
                    if is_mapped:
                        mapped_with_common_slots += 1

                    plan = None if is_project else _find_plan_for_teacher(
                        t,
                        sec_free_by_day,
                        teacher_busy_slots[t.teacher_id],
                        teacher_busy_by_day[t.teacher_id],
                        room_busy_slots,
                        rooms_by_type,
                        missing_l,
                        missing_t,
                        missing_p,
                        is_adm=course.is_adm,
                    )

                    if plan is not None or is_project:
                        available_faculty.append({
                            "teacher_id": t.teacher_id,
                            "teacher_name": t.teacher_name,
                            "department": t.department,
                            "current_hours": cur_hrs,
                            "max_hours": t.max_hours_per_week,
                            "utilization": round((cur_hrs / max(1, t.max_hours_per_week)) * 100, 2),
                            "remaining_capacity": rem_cap,
                            "is_mapped": is_mapped,
                            "common_free_slots_count": len(common_slots),
                            "sample_free_slots": [_format_slot(ts)["label"] for ts in common_slots[:6]],
                        })
                        if best_teacher is None and (plan is not None or is_project):
                            best_teacher = {
                                "teacher_id": t.teacher_id,
                                "teacher_name": t.teacher_name,
                                "department": t.department,
                                "current_hours": cur_hrs,
                                "max_hours": t.max_hours_per_week,
                                "is_mapped": is_mapped,
                            }
                            best_plan = plan or []

            # Available rooms matching needed types during section free slots
            needed_types = []
            if missing_p > 0 and not is_project:
                needed_types.append("LAB")
            if missing_l + missing_t > 0 and not is_project:
                needed_types.append("CLASSROOM")

            available_rooms = []
            for r_type in needed_types:
                for r in rooms_by_type.get(r_type, []):
                    free_for_sec = [
                        ts for ts in sec_free_slots
                        if (r.room_id, ts.slot_id) not in room_busy_slots
                    ]
                    if free_for_sec:
                        available_rooms.append({
                            "room_id": r.room_id,
                            "block": r.block,
                            "floor": r.floor,
                            "room_type": r.room_type,
                            "capacity": r.capacity,
                            "free_slot_count": len(free_for_sec),
                            "sample_free_slots": [_format_slot(ts)["label"] for ts in free_for_sec[:6]],
                        })
            available_rooms.sort(key=lambda r: (-r["free_slot_count"], r["room_id"]))

            # Diagnose root-cause reasons
            reasons = []
            if not mapped_teachers:
                reasons.append("No TeacherCourseMapping exists for this course.")
            elif mapped_with_cap == 0:
                reasons.append(
                    f"All {len(mapped_teachers)} mapped teacher(s) are at or near their <100% weekly hour limit (strict cap = max_hours - 1)."
                )
            elif mapped_with_common_slots == 0:
                reasons.append(
                    f"Mapped teacher(s) have capacity, but none share {missing_total} common free timeslot(s) with section {sec.class_id}."
                )
            elif not any(f["is_mapped"] for f in available_faculty):
                if missing_p > 0:
                    reasons.append(
                        f"No mapped teacher has a valid {missing_p}-hour contiguous non-break LAB window and free LAB room with {sec.class_id}."
                    )
                else:
                    reasons.append(
                        f"No mapped teacher has free CLASSROOM availability and <=4 continuous hours at overlapping free slots with {sec.class_id}."
                    )
            else:
                reasons.append(
                    "Course entries are missing from this partial schedule (e.g., solver backtracking/fallback stopped early or a previously assigned teacher was removed), while valid mapped faculty, slots, and rooms are currently free."
                )

            if not any(f["is_mapped"] for f in available_faculty) and any(not f["is_mapped"] for f in available_faculty):
                reasons.append(
                    f"Department fallback faculty in {sec.department} with <100% capacity are available to cover this course."
                )

            if not is_project and needed_types and not available_rooms:
                reasons.append(f"No {', '.join(needed_types)} rooms are free during {sec.class_id}'s open timeslots.")

            if best_teacher and best_plan:
                slot_summary = ", ".join(
                    f"{p['day']} Slot {p['slot_number']} ({p['room_id']})" for p in best_plan
                )
                strategy = (
                    f"Assign {best_teacher['teacher_name']} ({best_teacher['teacher_id']}, "
                    f"{'Mapped' if best_teacher['is_mapped'] else 'Dept Fallback'}, "
                    f"{best_teacher['current_hours']}/{best_teacher['max_hours']}h) at {slot_summary}."
                )
                feasible = True
            elif best_teacher and is_project:
                strategy = (
                    f"Assign {best_teacher['teacher_name']} ({best_teacher['teacher_id']}) "
                    f"for Project Phase slots (no physical room required)."
                )
                feasible = True
            else:
                strategy = (
                    "No conflict-free single-step allocation found under current <100% faculty caps and room limits; "
                    "free a teacher slot via Faculty Swap or Drag-and-Drop, or add a TeacherCourseMapping."
                )
                feasible = False

            unallocated_courses.append({
                "id": f"{sec.class_id}__{course.course_id}",
                "section_id": sec.class_id,
                "year": sec.year,
                "department": sec.department,
                "course_id": course.course_id,
                "course_name": course.course_name,
                "is_lab": course.is_lab or missing_p > 0,
                "is_elective": False,
                "lectures": expected_l,
                "theory": expected_t,
                "practicals": expected_p,
                "expected_slots": expected_total,
                "placed_slots": placed_count,
                "missing_slots": missing_total,
                "required_room_types": needed_types if needed_types else ["NONE"],
                "primary_reason": reasons[0],
                "reasons": reasons,
                "probable_allocation": {
                    "feasible": feasible,
                    "strategy": strategy,
                    "recommended_teacher": best_teacher,
                    "recommended_slots": best_plan or [],
                },
                "available_faculty": available_faculty[:12],
                "available_rooms": available_rooms[:12],
            })

    # Also check classes placed with room=None (TBA), excluding Project Phase
    tba_entries = []
    for e in entries:
        if e.room_id is None and "project phase" not in e.course.course_name.lower():
            needed_type = "LAB" if e.is_lab_session else "CLASSROOM"
            free_rooms = [
                {
                    "room_id": r.room_id,
                    "block": r.block,
                    "floor": r.floor,
                    "room_type": r.room_type,
                    "capacity": r.capacity,
                }
                for r in rooms_by_type.get(needed_type, [])
                if (r.room_id, e.timeslot_id) not in room_busy_slots
            ]
            tba_entries.append({
                "entry_id": e.id,
                "section_id": e.section_id,
                "course_id": e.course_id,
                "course_name": e.course.course_name,
                "teacher_id": e.teacher_id,
                "teacher_name": e.teacher.teacher_name,
                "session_type": e.session_type,
                "timeslot": _format_slot(e.timeslot),
                "required_room_type": needed_type,
                "available_rooms": free_rooms[:8],
            })

    conflict_count = ConflictLog.objects.filter(schedule=schedule, resolved=False).count()

    return {
        "schedule": {
            "schedule_id": schedule.schedule_id,
            "name": schedule.name,
            "semester": schedule.semester,
            "year": schedule.year,
            "status": schedule.status,
            "quality_score": schedule.quality_score,
            "created_at": schedule.created_at.isoformat(),
            "total_entries": len(entries),
        },
        "summary": {
            "unallocated_count": len(unallocated_courses),
            "total_missing_slots": total_missing_slots,
            "tba_room_count": len(tba_entries),
            "conflict_count": conflict_count,
        },
        "unallocated_courses": unallocated_courses,
        "tba_room_entries": tba_entries,
    }


def apply_probable_allocation(schedule, section_id, course_id, teacher_id, allocations):
    """Apply a recommended allocation plan for an unallocated course."""
    section = Section.objects.get(class_id=section_id)
    course = Course.objects.get(course_id=course_id)
    teacher = Teacher.objects.get(teacher_id=teacher_id)

    if not allocations:
        raise ValueError("No slot allocations provided.")

    with transaction.atomic():
        current_entries = ScheduleEntry.objects.filter(schedule=schedule)
        current_teacher_hours = current_entries.filter(teacher=teacher).values("timeslot_id").distinct().count()
        new_slot_ids = {a["slot_id"] for a in allocations}

        if current_teacher_hours + len(new_slot_ids) >= teacher.max_hours_per_week:
            raise ValueError(
                f"Assigning {len(new_slot_ids)} slot(s) would bring {teacher.teacher_name} to "
                f"{current_teacher_hours + len(new_slot_ids)}/{teacher.max_hours_per_week}h (>= 100%)."
            )

        created = []
        for alloc in allocations:
            ts = TimeSlot.objects.get(slot_id=alloc["slot_id"])
            room = Room.objects.get(room_id=alloc["room_id"]) if alloc.get("room_id") else None
            s_type = alloc.get("session_type", "LECTURE")

            if current_entries.filter(section=section, timeslot=ts).exists():
                raise ValueError(f"Section {section.class_id} is already occupied at {ts.day} Slot {ts.slot_number}.")
            if current_entries.filter(teacher=teacher, timeslot=ts).exists():
                raise ValueError(f"Teacher {teacher.teacher_name} is already busy at {ts.day} Slot {ts.slot_number}.")
            if room and current_entries.filter(room=room, timeslot=ts).exists():
                raise ValueError(f"Room {room.room_id} is already booked at {ts.day} Slot {ts.slot_number}.")

            entry = ScheduleEntry.objects.create(
                schedule=schedule,
                section=section,
                course=course,
                teacher=teacher,
                room=room,
                timeslot=ts,
                is_lab_session=(s_type == "PRACTICAL"),
                session_type=s_type,
                constraint_reason="Allocated via Partial Timetable Diagnostics",
            )
            created.append(entry.id)

        return created
