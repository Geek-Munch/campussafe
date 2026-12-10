import qrcode

from django.core.exceptions import ValidationError
from django.utils import timezone

from .models import VisitorPass


def generate_pass_qr(visitor_pass):

    if not isinstance(visitor_pass, VisitorPass):
        raise TypeError("visitor_pass must be a VisitorPass instance.")

    qr = qrcode.QRCode(
        version=1,
        box_size=10,
        border=4,
    )

    qr.add_data(str(visitor_pass.token))
    qr.make(fit=True)

    return qr.make_image()


def verify_pass_token(token, *, allow_expired=False):


    try:
        visitor_pass = VisitorPass.objects.select_related(
            "visitor_visit",
            "group_visit",
        ).get(token=token)
    except VisitorPass.DoesNotExist:
        raise ValidationError("Invalid visitor pass.")

    if not visitor_pass.is_active:
        raise ValidationError("This visitor pass is inactive.")

    if not allow_expired and visitor_pass.expires_at <= timezone.now():
        raise ValidationError("This visitor pass has expired.")


    return visitor_pass