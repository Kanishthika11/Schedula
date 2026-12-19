from django.core.management.base import BaseCommand
from django.db import connections
from core.models import AuditLog


class Command(BaseCommand):
    help = "Ensure the audit_logs table exists on the active audit_db connection."

    def handle(self, *args, **options):
        conn = connections['audit_db']
        table_name = AuditLog._meta.db_table
        existing_tables = conn.introspection.table_names()

        if table_name in existing_tables:
            self.stdout.write(self.style.SUCCESS(f"Table '{table_name}' already exists."))
            return

        with conn.schema_editor() as schema_editor:
            schema_editor.create_model(AuditLog)

        self.stdout.write(self.style.SUCCESS(f"Created missing table '{table_name}'."))
