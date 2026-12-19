import os
from django.core.management.base import BaseCommand
from core.models import User


class Command(BaseCommand):
    help = "Ensure the admin user exists and matches ADMIN_INITIAL_PASSWORD."

    def handle(self, *args, **options):
        password = os.environ.get('ADMIN_INITIAL_PASSWORD')
        if not password:
            self.stdout.write("ADMIN_INITIAL_PASSWORD not set; skipping admin sync.")
            return

        email = os.environ.get('ADMIN_INITIAL_EMAIL', 'admin@example.com')
        user = User.objects.filter(username='admin').first()

        if user is None:
            User.objects.create_superuser('admin', email, password, role='ADMIN')
            self.stdout.write(self.style.SUCCESS("Created superuser 'admin' with role ADMIN."))
            return

        user.role = 'ADMIN'
        user.is_superuser = True
        user.is_staff = True
        user.is_active = True
        user.set_password(password)
        user.save()
        self.stdout.write(self.style.SUCCESS("Updated 'admin' credentials and role ADMIN."))
