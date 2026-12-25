import io
import secrets

from PIL import Image, ImageOps


ALLOWED_FORMATS = {"JPEG": ("image/jpeg", "jpg"), "PNG": ("image/png", "png"),
                   "WEBP": ("image/webp", "webp")}


def reencode_photo(data: bytes, max_bytes: int) -> tuple[bytes, str, str]:
    if not data:
        raise ValueError("Photo is empty.")
    if len(data) > max_bytes:
        raise ValueError("Photo is too large.")
    try:
        with Image.open(io.BytesIO(data)) as source:
            source.load()
            image_format = source.format
            if image_format not in ALLOWED_FORMATS:
                raise ValueError("Photo must be JPEG, PNG, or WebP.")
            image = ImageOps.exif_transpose(source)
            if image.mode not in ("RGB", "RGBA"):
                image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
            image.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
            # Drop all source metadata (EXIF/GPS/XMP/PNG text/ICC chunks) via a clean copy.
            clean = Image.new(image.mode, image.size)
            clean.paste(image)
            output = io.BytesIO()
            if image_format == "JPEG":
                if clean.mode != "RGB":
                    clean = clean.convert("RGB")
                clean.save(output, format="JPEG", quality=82, optimize=True,
                           exif=b"", icc_profile=b"")
            elif image_format == "PNG":
                clean.save(output, format="PNG", optimize=True)
            else:
                clean.save(output, format="WEBP", quality=82, method=6, exif=b"", icc_profile=b"")
            content_type, extension = ALLOWED_FORMATS[image_format]
    except (OSError, ValueError) as exc:
        if isinstance(exc, ValueError):
            raise
        raise ValueError("Photo content is not readable.") from exc
    return output.getvalue(), content_type, f"photos/{secrets.token_hex(16)}.{extension}"
