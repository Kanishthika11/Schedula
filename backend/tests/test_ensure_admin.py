import pytest
from django.core.management import call_command
from core.models import User


@pytest.mark.django_db(databases=['default', 'audit_db'])
def test_ensure_admin_creates_and_updates_password(monkeypatch):
    monkeypatch.setenv('ADMIN_INITIAL_PASSWORD', 'FirstPass!99')
    call_command('ensure_admin')

    admin = User.objects.get(username='admin')
    assert admin.role == 'ADMIN'
    assert admin.is_superuser is True
    assert admin.check_password('FirstPass!99')

    monkeypatch.setenv('ADMIN_INITIAL_PASSWORD', 'UpdatedPass!88')
    call_command('ensure_admin')

    admin.refresh_from_db()
    assert admin.check_password('UpdatedPass!88')
