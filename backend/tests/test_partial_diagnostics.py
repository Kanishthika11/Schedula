import pytest
from core.models import (
    Course,
    Room,
    Schedule,
    ScheduleEntry,
    Section,
    Teacher,
    TeacherCourseMapping,
    TimeSlot,
)


@pytest.mark.django_db(databases=['default', 'audit_db'])
def test_partial_diagnostics_and_apply_allocation(api_client, admin_user, faculty_user):
    teacher_busy = Teacher.objects.create(
        teacher_id='T101',
        teacher_name='Busy Faculty',
        email='busy@test.com',
        department='CSE',
        max_hours_per_week=2,
    )
    teacher_free = Teacher.objects.create(
        teacher_id='T102',
        teacher_name='Free Faculty',
        email='free@test.com',
        department='CSE',
        max_hours_per_week=6,
    )
    room = Room.objects.create(
        room_id='C101',
        block='AB3',
        floor=1,
        room_type='CLASSROOM',
        capacity=65,
    )
    section = Section.objects.create(
        class_id='CSE1Z',
        year=1,
        section='Z',
        department='CSE',
    )
    placed_course = Course.objects.create(
        course_id='23CSE191',
        course_name='Placed Course',
        year=1,
        semester='odd',
        lectures=1,
        theory=0,
        practicals=0,
        credits=1,
        weekly_slots=1,
    )
    missing_course = Course.objects.create(
        course_id='23CSE192',
        course_name='Missing Core Course',
        year=1,
        semester='odd',
        lectures=2,
        theory=0,
        practicals=0,
        credits=2,
        weekly_slots=2,
    )
    TeacherCourseMapping.objects.create(teacher=teacher_busy, course=placed_course)
    TeacherCourseMapping.objects.create(teacher=teacher_busy, course=missing_course)
    TeacherCourseMapping.objects.create(teacher=teacher_free, course=missing_course)

    ts1 = TimeSlot.objects.create(
        slot_id='MON_1', day='MON', slot_number=1, start_time='08:00', end_time='08:50'
    )
    ts2 = TimeSlot.objects.create(
        slot_id='TUE_1', day='TUE', slot_number=1, start_time='08:00', end_time='08:50'
    )
    ts3 = TimeSlot.objects.create(
        slot_id='WED_1', day='WED', slot_number=1, start_time='08:00', end_time='08:50'
    )

    schedule = Schedule.objects.create(
        name='Partial Test Sem',
        year=1,
        semester='odd',
        status='PARTIAL',
        quality_score=85.0,
    )
    ScheduleEntry.objects.create(
        schedule=schedule,
        section=section,
        course=placed_course,
        teacher=teacher_busy,
        room=room,
        timeslot=ts1,
        is_lab_session=False,
        session_type='LECTURE',
    )

    # Faculty role must be denied access to partial diagnostics
    api_client.force_authenticate(user=faculty_user)
    denied = api_client.get('/api/scheduler/partial-diagnostics')
    assert denied.status_code == 403

    # Admin receives diagnostics + probable allocation + available faculty/rooms
    api_client.force_authenticate(user=admin_user)
    resp = api_client.get(f'/api/scheduler/partial-diagnostics?schedule_id={schedule.schedule_id}')
    assert resp.status_code == 200
    payload = resp.json()
    assert payload['schedule']['schedule_id'] == schedule.schedule_id
    assert payload['summary']['unallocated_count'] == 1
    assert payload['summary']['total_missing_slots'] == 2

    item = payload['unallocated_courses'][0]
    assert item['course_id'] == '23CSE192'
    assert item['section_id'] == 'CSE1Z'
    assert item['missing_slots'] == 2
    assert len(item['reasons']) >= 1
    assert item['probable_allocation']['feasible'] is True
    assert item['probable_allocation']['recommended_teacher']['teacher_id'] == 'T102'
    assert len(item['probable_allocation']['recommended_slots']) == 2
    assert any(r['room_id'] == 'C101' for r in item['available_rooms'])

    # Strict <100% workload cap blocks assigning T101 (already at 1/2h, +2 would exceed cap)
    bad_apply = api_client.post(
        f'/api/scheduler/partial-diagnostics/{schedule.schedule_id}/allocate/',
        {
            'section_id': 'CSE1Z',
            'course_id': '23CSE192',
            'teacher_id': 'T101',
            'allocations': [
                {'slot_id': ts2.slot_id, 'room_id': 'C101', 'session_type': 'LECTURE'},
                {'slot_id': ts3.slot_id, 'room_id': 'C101', 'session_type': 'LECTURE'},
            ],
        },
        format='json',
    )
    assert bad_apply.status_code == 400
    assert '100%' in bad_apply.json()['error']

    # Applying the recommended plan succeeds and clears the unallocated course
    plan = item['probable_allocation']
    good_apply = api_client.post(
        f'/api/scheduler/partial-diagnostics/{schedule.schedule_id}/allocate/',
        {
            'section_id': item['section_id'],
            'course_id': item['course_id'],
            'teacher_id': plan['recommended_teacher']['teacher_id'],
            'allocations': [
                {
                    'slot_id': s['slot_id'],
                    'room_id': s['room_id'],
                    'session_type': s['session_type'],
                }
                for s in plan['recommended_slots']
            ],
        },
        format='json',
    )
    assert good_apply.status_code == 200
    res_data = good_apply.json()
    assert res_data['created_count'] == 2
    assert res_data['analysis']['summary']['unallocated_count'] == 0


@pytest.mark.django_db(databases=['default', 'audit_db'])
def test_partial_diagnostics_lab_windows_and_tba_rooms(api_client, admin_user):
    from django.contrib.auth import get_user_model

    User = get_user_model()
    hod_user = User.objects.create_user(
        username='hod_diag',
        password='password123',
        email='hoddiag@test.com',
        role='HOD',
    )

    teacher = Teacher.objects.create(
        teacher_id='T201',
        teacher_name='Lab Faculty',
        email='labfac@test.com',
        department='CSE',
        max_hours_per_week=10,
    )
    lab_room = Room.objects.create(
        room_id='L201',
        block='AB2',
        floor=2,
        room_type='LAB',
        capacity=65,
    )
    classroom = Room.objects.create(
        room_id='C201',
        block='AB3',
        floor=2,
        room_type='CLASSROOM',
        capacity=65,
    )
    section = Section.objects.create(
        class_id='CSE2A',
        year=2,
        section='A',
        department='CSE',
    )

    lab_course = Course.objects.create(
        course_id='23CSE281',
        course_name='Operating Systems Lab',
        year=2,
        semester='odd',
        lectures=0,
        theory=0,
        practicals=2,
        credits=1,
        weekly_slots=2,
        is_lab=True,
    )
    theory_course = Course.objects.create(
        course_id='23CSE201',
        course_name='Operating Systems',
        year=2,
        semester='odd',
        lectures=1,
        theory=0,
        practicals=0,
        credits=1,
        weekly_slots=1,
    )
    project_course = Course.objects.create(
        course_id='23CSE299',
        course_name='Project Phase I',
        year=2,
        semester='odd',
        lectures=1,
        theory=0,
        practicals=0,
        credits=1,
        weekly_slots=1,
    )
    TeacherCourseMapping.objects.create(teacher=teacher, course=lab_course)
    TeacherCourseMapping.objects.create(teacher=teacher, course=theory_course)

    # Slots: MON1 & MON2 are valid contiguous non-break window; MON3 is occupied below
    ts_m1 = TimeSlot.objects.create(slot_id='M1', day='MON', slot_number=1, start_time='08:00', end_time='08:50')
    ts_m2 = TimeSlot.objects.create(slot_id='M2', day='MON', slot_number=2, start_time='08:50', end_time='09:40')
    ts_m3 = TimeSlot.objects.create(slot_id='M3', day='MON', slot_number=3, start_time='09:50', end_time='10:40')
    ts_m4 = TimeSlot.objects.create(slot_id='M4', day='MON', slot_number=4, start_time='10:40', end_time='11:30')

    schedule = Schedule.objects.create(
        name='Lab Partial Test',
        year=2,
        semester='odd',
        status='PARTIAL',
        quality_score=78.0,
    )
    # Schedule non-project theory course with missing room (TBA) and a Project course with null room
    ScheduleEntry.objects.create(
        schedule=schedule,
        section=section,
        course=theory_course,
        teacher=teacher,
        room=None,
        timeslot=ts_m3,
        is_lab_session=False,
        session_type='LECTURE',
    )
    ScheduleEntry.objects.create(
        schedule=schedule,
        section=section,
        course=project_course,
        teacher=teacher,
        room=None,
        timeslot=ts_m4,
        is_lab_session=False,
        session_type='LECTURE',
    )

    api_client.force_authenticate(user=hod_user)
    resp = api_client.get(f'/api/scheduler/partial-diagnostics?schedule_id={schedule.schedule_id}')
    assert resp.status_code == 200
    data = resp.json()

    assert data['summary']['unallocated_count'] == 1
    assert data['summary']['tba_room_count'] == 1  # Project Phase excluded from TBA warning

    lab_item = data['unallocated_courses'][0]
    assert lab_item['course_id'] == '23CSE281'
    assert lab_item['probable_allocation']['feasible'] is True
    rec_slots = lab_item['probable_allocation']['recommended_slots']
    assert [s['slot_number'] for s in rec_slots] == [1, 2]
    assert all(s['room_id'] == lab_room.room_id and s['session_type'] == 'PRACTICAL' for s in rec_slots)

    tba_entry = data['tba_room_entries'][0]
    assert tba_entry['course_id'] == '23CSE201'
    assert any(r['room_id'] == classroom.room_id for r in tba_entry['available_rooms'])

    # Conflict check on apply endpoint: occupied section/teacher slot must return 400
    api_client.force_authenticate(user=admin_user)
    conflict_resp = api_client.post(
        f'/api/scheduler/partial-diagnostics/{schedule.schedule_id}/allocate/',
        {
            'section_id': section.class_id,
            'course_id': lab_course.course_id,
            'teacher_id': teacher.teacher_id,
            'allocations': [
                {'slot_id': ts_m3.slot_id, 'room_id': lab_room.room_id, 'session_type': 'PRACTICAL'},
            ],
        },
        format='json',
    )
    assert conflict_resp.status_code == 400


@pytest.mark.django_db(databases=['default', 'audit_db'])
def test_partial_diagnostics_empty_and_not_found(api_client, admin_user):
    api_client.force_authenticate(user=admin_user)

    empty_resp = api_client.get('/api/scheduler/partial-diagnostics')
    assert empty_resp.status_code == 200
    assert empty_resp.json()['partial_schedules'] == []
    assert empty_resp.json()['schedule'] is None

    # Create one PARTIAL schedule so requested unknown schedule_id resolves to 404
    Schedule.objects.create(name='Dummy Partial', year=1, semester='odd', status='PARTIAL')
    missing_resp = api_client.get('/api/scheduler/partial-diagnostics?schedule_id=99999')
    assert missing_resp.status_code == 404
