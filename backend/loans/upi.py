from urllib.parse import quote


def upi_link(vpa, name, paise, note):
    """A standard UPI payment link. Any UPI app can pay it, as a QR code or a tap."""
    fields = {"pa": vpa, "pn": name, "am": f"{paise // 100}.{paise % 100:02d}", "cu": "INR", "tn": note}
    return "upi://pay?" + "&".join(f"{k}={quote(str(v), safe='@.')}" for k, v in fields.items())


def receive_link(vpa, name):
    return f"upi://pay?pa={quote(vpa, safe='@.')}&pn={quote(name)}&cu=INR"
