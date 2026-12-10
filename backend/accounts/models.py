from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    class Role(models.TextChoices):
        STUDENT = "STUDENT", "Student"
        VISITOR = "VISITOR", "Visitor"
        SECURITY_OFFICER = "SECURITY_OFFICER", "Security Officer"
        ADMIN = "ADMIN", "Administrator"

    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.STUDENT,
    )

    phone = models.CharField(
        max_length=20,
        blank=True,
    )
    
    student_id_number = models.CharField(
        max_length=50,
        unique=True,
        null=True,
        blank=True,
        db_index=True,
    )
    
    is_residential = models.BooleanField(default=False)

    def __str__(self):
        return self.username