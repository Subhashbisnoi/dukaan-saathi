from saathi.domain import apply as A
from saathi.domain import pii


def test_aadhaar_masked_only_with_valid_checksum():
    good = A.demo_aadhaar("ramesh-kirana")
    text, found = pii.mask_text(f"mera aadhaar {good[:4]} {good[4:8]} {good[8:]} hai")
    assert good[:8] not in text.replace(" ", "")
    assert found[0].kind == "AADHAAR" and found[0].masked.endswith(good[-4:])
    bad = good[:-1] + str((int(good[-1]) + 1) % 10)
    assert pii.mask_text(f"number {bad}")[1] == []


def test_pan_mobile_masked_amounts_kept():
    text, found = pii.mask_text("PAN ABCPK4821R, phone 9876543210, 25000 rupaye chahiye")
    kinds = {f.kind for f in found}
    assert {"PAN", "MOBILE"} <= kinds
    assert "ABCPK4821R" not in text and "9876543210" not in text and "25000" in text


def test_otp_masked_only_when_asked():
    assert pii.mask_text("OTP 482913")[1] == []
    text, found = pii.mask_text("OTP 482913", otp=True)
    assert "482913" not in text and found[0].kind == "OTP"


def test_card_ocr_never_returns_raw_number():
    m = {"slug": "ramesh-kirana", "display_name": "Ramesh Kirana", "city": "Meerut", "category": "kirana"}
    app = {"steps": {"KYC": {"status": "active"}}, "step": "KYC", "order": ["KYC", "REVIEW"],
           "pii_store": {}, "pii_public": []}
    app["steps"]["REVIEW"] = {"status": "todo"}
    res = A.document(m, app, "AADHAAR", b"\xff\xd8" * 200, "image/jpeg")
    raw = A.demo_aadhaar("ramesh-kirana")
    assert raw not in str(res).replace(" ", "") and raw not in str(app).replace(" ", "")
    assert res["image_stored"] is False and res["missing"] == ["PAN"]
    A.document(m, app, "PAN", b"\xff\xd8" * 200, "image/jpeg")
    assert app["step"] == "REVIEW" and "ABCPK4821R" not in str(app)
