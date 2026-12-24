"""Pydantic request schemas (validation happens before any endpoint code runs)."""
import re
import unicodedata
import uuid
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

USERNAME_MAX_LEN = 30
USERNAME_RE = re.compile(r"^[a-z0-9_.]{3,30}$")
# Non-backtracking bounded email pattern (no nested/overlapping quantifiers)
EMAIL_RE = re.compile(r"^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-zA-Z0-9-]{1,63}(?:\.[a-zA-Z0-9-]{1,63})+$")
PHONE_RE = re.compile(r"^\+?[0-9]{7,15}$")


def normalize_contact(value: str) -> str:
    v = unicodedata.normalize("NFKC", str(value or "")).strip()
    if len(v) > 254:
        raise ValueError("Contact is too long")
    if EMAIL_RE.fullmatch(v):
        return v.lower()
    p = re.sub(r"[\s\-()]", "", v)
    if PHONE_RE.fullmatch(p):
        return p
    raise ValueError("Enter a valid email address or phone number")


def contact_kind(contact: str) -> str:
    return "email" if "@" in contact else "phone"


def check_uuid(v: str) -> str:
    try:
        return str(uuid.UUID(str(v)))
    except ValueError:
        raise ValueError("invalid id")


Code = Field(pattern=r"^\d{6}$")
CTA_LABELS = ("Watch", "Visit site", "Learn more")
# v7: post `format` is derived from the upload type (the Create studio picks the type from the file)
FORMAT_BY_TYPE = {"video": "video", "clip": "reel", "photo": "post", "community": "post", "story": "post"}


def normalize_username_input(v: str) -> str:
    """Normalize with NFKC + strip/lowercase/@ to prevent Unicode homoglyph cloning."""
    return unicodedata.normalize("NFKC", str(v or "")).strip().lower().lstrip("@")


def clean_username(v: str) -> str:
    v = normalize_username_input(v)
    if len(v) > USERNAME_MAX_LEN or not v.isascii() or not USERNAME_RE.fullmatch(v):
        raise ValueError("Username must be 3-30 ASCII characters: letters, numbers, . or _")
    return v


def check_password_bytes(v: str) -> str:
    """Enforce bcrypt's 72-byte UTF-8 input ceiling."""
    if len(str(v).encode("utf-8")) > 72:
        raise ValueError("Password is too long (max 72 bytes)")
    return v


def clean_display_name(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("Display name is required")
    return v


class SignupIn(BaseModel):
    username: str
    contact: str
    display_name: str = Field(min_length=1, max_length=40)
    password: str = Field(min_length=8, max_length=72)

    @field_validator("username")
    @classmethod
    def _username(cls, v: str) -> str:
        return clean_username(v)

    @field_validator("contact")
    @classmethod
    def _contact(cls, v: str) -> str:
        return normalize_contact(v)

    @field_validator("display_name")
    @classmethod
    def _dn(cls, v: str) -> str:
        return clean_display_name(v)

    @field_validator("password")
    @classmethod
    def _pw(cls, v: str) -> str:
        return check_password_bytes(v)


class GoogleIn(BaseModel):
    """v7: the Supabase Auth access token the browser got after 'Continue with Google' (verified server-side)."""
    access_token: str = Field(min_length=20, max_length=4000)


class GoogleSetupIn(BaseModel):
    """v7: onboarding for a brand-new Google user - they pick @username + display name."""
    setup_token: str = Field(min_length=20, max_length=4000)
    username: str
    display_name: str = Field(min_length=1, max_length=40)

    @field_validator("username")
    @classmethod
    def _username(cls, v: str) -> str:
        return clean_username(v)

    @field_validator("display_name")
    @classmethod
    def _dn(cls, v: str) -> str:
        return clean_display_name(v)


class LoginIn(BaseModel):
    identifier: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=1, max_length=72)

    @field_validator("password")
    @classmethod
    def _pw(cls, v: str) -> str:
        return check_password_bytes(v)


class VerifyOtpIn(BaseModel):
    code: str = Code
    identifier: Optional[str] = Field(default=None, max_length=120)  # signup flow
    mfa_token: Optional[str] = None                                  # login flow


class ResendIn(BaseModel):
    identifier: Optional[str] = Field(default=None, max_length=120)
    mfa_token: Optional[str] = None


class TwoFAVerifyIn(BaseModel):
    code: str = Code
    mfa_token: Optional[str] = None


class TwoFADisableIn(BaseModel):
    password: str = Field(min_length=1, max_length=72)
    code: str = Code

    @field_validator("password")
    @classmethod
    def _pw(cls, v: str) -> str:
        return check_password_bytes(v)


class FollowIn(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    follow: bool = True


class ProfileUpdate(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=1, max_length=40)
    bio: Optional[str] = Field(default=None, max_length=160)
    avatar_path: Optional[str] = Field(default=None, max_length=300)
    # v8: community safety / privacy controls
    account_privacy: Optional[Literal["public", "private"]] = None
    who_can_message: Optional[Literal["everyone", "followers", "nobody"]] = None
    who_can_comment: Optional[Literal["everyone", "followers", "nobody"]] = None
    presence_mode: Optional[Literal["online", "dnd", "offline"]] = None
    # v12: hybrid profile + AI controls
    # v20: profile_type changes only through POST /account/switch-tier
    ai_summaries_allowed: Optional[bool] = None
    ai_auto_reply: Optional[bool] = None
    ai_comment_rules: Optional[str] = Field(default=None, max_length=1000)
    ai_knowledge_base: Optional[str] = Field(default=None, max_length=8000)
    keyword_filters: Optional[str] = Field(default=None, max_length=1000)


class KeyIn(BaseModel):
    public_key: str = Field(min_length=20, max_length=2000)
    key_backup: Optional[str] = Field(default=None, max_length=4000)  # password-encrypted private key (opaque)


class KeysIn(BaseModel):
    usernames: List[str] = Field(min_length=1, max_length=50)


class PostCreate(BaseModel):
    type: Literal["video", "clip", "photo", "story", "community"]
    title: str = Field(default="", max_length=100)
    caption: str = Field(default="", max_length=1000)
    visibility: Literal["public", "followers"] = "public"
    media_path: Optional[str] = Field(default=None, min_length=3, max_length=300)
    poster_path: Optional[str] = Field(default=None, max_length=300)
    mime: Optional[str] = Field(default=None, max_length=100)
    music: str = Field(default="", max_length=800)
    duration: float = Field(default=0, ge=0, le=86400)
    size: int = Field(default=0, ge=0)
    is_sponsored: bool = False                                  # v6: creator promotes this upload as a Sponsored ad
    cta_label: str = Field(default="", max_length=24)           # v6: Watch / Visit site / Learn more
    cta_url: str = Field(default="", max_length=400)            # v6: https link for the CTA button (optional for 'Watch')
    format: Optional[Literal["video", "reel", "post"]] = None   # v7: omitted = derived from type; must match the type if sent
    allow_download: bool = True                                 # v7: creator can hide the Download button
    ad_placement: Literal["none", "feed", "preroll", "midroll"] = "none"   # v7: where the promoted post is shown
    ad_budget: float = Field(default=0, ge=0, le=1_000_000)     # v7: creator-declared budget (no payments are processed)
    access_level: Literal["public", "followers_only", "member_only"] = "public"   # v20
    is_ai_generated: bool = False                               # v20: creator's AI disclosure

    @field_validator("ad_budget")
    @classmethod
    def _budget(cls, v): return round(v, 2)

    @field_validator("music")
    @classmethod
    def _music(cls, v): return clean_music(v)

    @field_validator("cta_label")
    @classmethod
    def _cta_label(cls, v):
        v = (v or "").strip()
        if v and v not in CTA_LABELS:
            raise ValueError("Button must be Watch, Visit site or Learn more")
        return v

    @field_validator("cta_url")
    @classmethod
    def _cta_url(cls, v):
        v = (v or "").strip()
        if not v:
            return ""
        from urllib.parse import urlparse
        u = urlparse(v)
        if u.scheme != "https" or not u.hostname or "." not in u.hostname:
            raise ValueError("Ad links must be https:// URLs")
        return v


class LikeIn(BaseModel):
    post_id: str

    @field_validator("post_id")
    @classmethod
    def _id(cls, v): return check_uuid(v)


class RepostIn(BaseModel):
    post_id: str
    note: str = Field(default="", max_length=120)
    remove: Optional[bool] = None

    @field_validator("post_id")
    @classmethod
    def _id(cls, v): return check_uuid(v)


class ViewIn(BaseModel):
    post_id: str
    position: float = Field(default=0, ge=0)
    duration: float = Field(default=0, ge=0)
    count: bool = True  # False when only updating the resume position

    @field_validator("post_id")
    @classmethod
    def _id(cls, v): return check_uuid(v)


class ChatMemberKey(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    wrapped_key: Optional[str] = Field(default=None, max_length=2000)


class ChatCreate(BaseModel):
    type: Literal["direct", "group", "channel"]
    title: str = Field(default="", max_length=60)
    description: str = Field(default="", max_length=200)
    members: List[ChatMemberKey] = Field(default_factory=list, max_length=50)
    my_wrapped_key: Optional[str] = Field(default=None, max_length=2000)


class SendIn(BaseModel):
    conversation_id: str
    ciphertext: str = Field(min_length=1, max_length=12000)
    iv: str = Field(default="", max_length=100)
    key_epoch: int = Field(default=0, ge=0, le=1_000_000)   # v8: which conversation key epoch sealed this message

    @field_validator("conversation_id")
    @classmethod
    def _id(cls, v): return check_uuid(v)


# ---------------------------------------------------------------- v8: E2EE key management
HEX_ID_RE = re.compile(r"^[a-f0-9]{16,64}$")


def clean_jwk(v: str, what: str = "public key") -> str:
    """Accept only an EC P-256 PUBLIC JWK (never a private key) and re-serialise it canonically."""
    import json
    try:
        j = json.loads(v)
    except (TypeError, ValueError):
        raise ValueError(f"Invalid {what}")
    if not isinstance(j, dict) or j.get("kty") != "EC" or j.get("crv") != "P-256" or "d" in j:
        raise ValueError(f"Invalid {what}")
    x, y = j.get("x"), j.get("y")
    if not (isinstance(x, str) and isinstance(y, str) and 20 <= len(x) <= 64 and 20 <= len(y) <= 64):
        raise ValueError(f"Invalid {what}")
    return json.dumps({"kty": "EC", "crv": "P-256", "x": x, "y": y}, separators=(",", ":"))


class DeviceIn(BaseModel):
    device_id: str
    public_key: str = Field(min_length=20, max_length=600)
    label: str = Field(default="", max_length=60)

    @field_validator("device_id")
    @classmethod
    def _d(cls, v):
        if not HEX_ID_RE.match(v or ""):
            raise ValueError("Invalid device id")
        return v

    @field_validator("public_key")
    @classmethod
    def _k(cls, v): return clean_jwk(v)


class WrapItem(BaseModel):
    user_id: str
    device_id: str
    eph_pub: str = Field(min_length=20, max_length=600)
    wrapped: str = Field(min_length=20, max_length=600)

    @field_validator("user_id")
    @classmethod
    def _u(cls, v): return check_uuid(v)

    @field_validator("device_id")
    @classmethod
    def _d(cls, v):
        if not HEX_ID_RE.match(v or ""):
            raise ValueError("Invalid device id")
        return v

    @field_validator("eph_pub")
    @classmethod
    def _e(cls, v): return clean_jwk(v, "ephemeral key")


class WrapsIn(BaseModel):
    epoch: int = Field(ge=1, le=1_000_000)
    wraps: List[WrapItem] = Field(min_length=1, max_length=400)


class RotateIn(WrapsIn):
    """Start epoch `epoch` (= current + 1) with a fresh random key wrapped for every active member device."""
    pass


class BackupIn(BaseModel):
    backup: str = Field(min_length=20, max_length=600_000)   # sealed by the client with the user's recovery key (opaque)


class AddMembersIn(BaseModel):
    usernames: List[str] = Field(min_length=1, max_length=20)


# ---------------------------------------------------------------- v8: community safety
REPORT_REASONS = ("spam", "harassment", "hate", "violence", "nudity", "scam", "self_harm", "impersonation", "other")


class BlockIn(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    block: bool = True


class ReportIn(BaseModel):
    target_type: Literal["user", "post", "comment", "message"]
    target_id: str = Field(min_length=1, max_length=64)
    reason: Literal["spam", "harassment", "hate", "violence", "nudity", "scam", "self_harm", "impersonation", "other"]
    details: str = Field(default="", max_length=1000)


class FollowRequestIn(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    approve: bool = True


def clean_gif(v) -> str:
    """A comment GIF is an https GIPHY/Tenor URL, or a built-in sticker written as 'sticker:<emoji>'. '' = none."""
    v = (v or "").strip()
    if not v:
        return ""
    if v.startswith("sticker:"):
        if not 0 < len(v) - 8 <= 12:
            raise ValueError("Invalid sticker")
        return v
    from urllib.parse import urlparse
    u = urlparse(v)
    host = (u.hostname or "").lower()
    ok = u.scheme == "https" and any(host == d or host.endswith("." + d) for d in ("giphy.com", "tenor.com", "tenor.googleapis.com"))
    if not ok or len(v) > 400:
        raise ValueError("Unsupported GIF link")
    return v


class CommentIn(BaseModel):
    post_id: str
    body: str = Field(default="", max_length=500)
    parent_id: Optional[str] = None
    gif_url: str = Field(default="", max_length=420)   # v6: GIF / sticker comment

    @field_validator("gif_url")
    @classmethod
    def _gif(cls, v): return clean_gif(v)

    @model_validator(mode="after")
    def _non_empty(self):
        if not self.body.strip() and not self.gif_url:
            raise ValueError("Write a comment or pick a GIF")
        return self

    @field_validator("post_id")
    @classmethod
    def _p(cls, v): return check_uuid(v)

    @field_validator("parent_id")
    @classmethod
    def _c(cls, v): return check_uuid(v) if v else None


class CommentLikeIn(BaseModel):
    comment_id: str

    @field_validator("comment_id")
    @classmethod
    def _id(cls, v): return check_uuid(v)


class SaveIn(BaseModel):
    post_id: str

    @field_validator("post_id")
    @classmethod
    def _id(cls, v): return check_uuid(v)


def _safe_media_url(v) -> str:
    """Only https URLs on Apple's preview/artwork hosts (iTunes Search API) are accepted for music tracks."""
    from urllib.parse import urlparse
    u = urlparse(str(v or ""))
    host = (u.hostname or "").lower()
    ok = u.scheme == "https" and (host == "api.audius.co" or host == "apple.com" or host.endswith(".apple.com") or host.endswith(".mzstatic.com"))
    if not ok or len(str(v)) > 400:
        raise ValueError("Unsupported music link")
    return str(v)


def clean_track(t) -> Optional[dict]:
    """Normalise a music track {title, artist, url, cover}; None when empty. Raises ValueError for bad links."""
    if not t:
        return None
    if not isinstance(t, dict):
        raise ValueError("Invalid track")
    title, artist = str(t.get("title") or "").strip()[:80], str(t.get("artist") or "").strip()[:80]
    if not title:
        raise ValueError("Track needs a title")
    cover = str(t.get("cover") or "")
    out = {"title": title, "artist": artist, "url": _safe_media_url(t.get("url")), "cover": _safe_media_url(cover) if cover else ""}
    # v6: the part of the 30 s preview the user picked in the clip selector (seconds)
    try:
        start, length = float(t.get("start") or 0), float(t.get("len") or 0)
    except (TypeError, ValueError):
        start, length = 0.0, 0.0
    if length > 0:
        out["start"] = round(min(max(start, 0.0), 3600.0), 1)
        out["len"] = round(min(max(length, 3.0), 600.0), 1)
    try:
        dur = float(t.get("dur") or 0)
        if 0 < dur <= 3600:
            out["dur"] = round(dur, 1)
    except (TypeError, ValueError):
        pass
    if t.get("lyric_offset_sec") is not None:
        try:
            off = float(t.get("lyric_offset_sec"))
            if 0 <= off <= 3600:
                out["lyric_offset_sec"] = round(off, 2)
        except (TypeError, ValueError):
            pass
    return out


def clean_music(v: str) -> str:
    """Post music tag: plain text (max 80 chars) or a JSON track {title, artist, url, cover, start, len} from the Music Library."""
    import json
    v = (v or "").strip()
    if v.startswith("{"):
        try:
            t = clean_track(json.loads(v))
        except (ValueError, TypeError):
            raise ValueError("Invalid music track")
        return json.dumps(t, separators=(",", ":"))
    return v[:80]


class NoteIn(BaseModel):
    text: str = Field(default="", max_length=60)
    music: str = Field(default="", max_length=60)
    track: Optional[dict] = None   # {title, artist, url, cover, start, len} from Audius or iTunes
    color: Literal["", "grey", "magenta", "sky", "violet", "emerald", "amber", "dual"] = ""

    @field_validator("track")
    @classmethod
    def _track(cls, v): return clean_track(v)


class NoteLikeIn(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    like: bool = True


class PinCommentIn(BaseModel):
    comment_id: str

    @field_validator("comment_id")
    @classmethod
    def _id(cls, v): return check_uuid(v)


class EditMessageIn(BaseModel):
    """Edit own message: the client re-encrypts the new text and sends the new ciphertext + iv."""
    message_id: str
    ciphertext: str = Field(min_length=1, max_length=12000)
    iv: str = Field(default="", max_length=100)

    @field_validator("message_id")
    @classmethod
    def _id(cls, v): return check_uuid(v)


class PinMessageIn(BaseModel):
    conversation_id: str
    message_id: Optional[str] = None   # None / null unpins

    @field_validator("conversation_id")
    @classmethod
    def _c(cls, v): return check_uuid(v)

    @field_validator("message_id")
    @classmethod
    def _m(cls, v): return check_uuid(v) if v else None


class AudioIn(BaseModel):
    """Save / unsave a song (iTunes preview metadata) in 'Saved Audios'."""
    title: str = Field(min_length=1, max_length=80)
    artist: str = Field(default="", max_length=80)
    url: str
    cover: str = ""

    @field_validator("url")
    @classmethod
    def _u(cls, v): return _safe_media_url(v)

    @field_validator("cover")
    @classmethod
    def _c(cls, v): return _safe_media_url(v) if v else ""


class ReactIn(BaseModel):
    message_id: str
    emoji: str = Field(default="", max_length=16)  # "" removes my reaction

    @field_validator("message_id")
    @classmethod
    def _id(cls, v): return check_uuid(v)
