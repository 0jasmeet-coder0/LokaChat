"""v27: Loka Orbs engine - wallet, shop + cosmetics, gifts, quests, Razorpay/UPI top-ups.

Registered in main.py as `app.include_router(v27_orbs_engine.build_router(_helpers))`.
Routes live under `/v27/...` (the /api prefix is stripped by the app middleware).

Design notes
- Balance = earned_orbs + paid_orbs, shown to the user as ONE number. Spending always drains earned_orbs first, then paid_orbs.
- supabase-py has no transactions, so every balance change is a compare-and-swap UPDATE on the users row
  (`... where earned_orbs = <old> and paid_orbs = <old> and creator_earnings_paise = <old>`) with retries.
  A lost race simply retries against the fresh row, so a balance can never go negative or be spent twice.
- Gifts: paid_orbs spent -> creator_earnings_paise (INR paise) for the receiver; earned_orbs spent -> receiver earned_orbs.
- Only helpers used from `_helpers`: current_user, table. Everything else is local, so this file does not depend on main.py internals.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import os
import random
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

log = logging.getLogger("v27")

# ------------------------------------------------------------------ tunables
STARTER_ORBS = 250                                   # default of users.earned_orbs (v27.sql)
PREMIUM_MULTIPLIER = 1.2                             # quest rewards while premium_until > now()
CREATOR_PAISE_PER_PAID_ORB = int(os.getenv("ORB_CREATOR_PAISE", "30"))   # creator payout per paid orb gifted
TZ = timezone(timedelta(minutes=int(os.getenv("ORBS_TZ_OFFSET_MIN", "330"))))   # quest day boundary (default IST)
BEAT_SECONDS = 60          # one accepted heartbeat = 60 s of watch time
BEAT_MIN_GAP = 55          # a beat sooner than this after the last one is ignored
BEAT_MAX_GAP = 150         # a longer silence means the viewer was away: the beat only restarts the clock
REEL_MIN_GAP = 1.5         # seconds between two counted reel views
MAX_IDLE_S = 90            # client-reported seconds since last touch/scroll/key; above this the beat is refused

# ------------------------------------------------------------------ catalog (built in; no table needed)
def _avatar(i, name, price, rarity, colors, anim, *, effect=None, variants=None, collection="featured",
            token_exclusive=False, token_redeemable=True, asset_url=None, particle=None):
    style = {"ring": colors, "anim": anim, "effect": effect or i}
    if particle:
        style["particle"] = particle
    d = {"id": i, "kind": "avatar_decor", "ui_kind": "avatar_decor", "name": name, "price": price, "rarity": rarity,
         "collection": collection, "token_exclusive": token_exclusive, "token_redeemable": token_redeemable,
         "style": style}
    if asset_url:
        d["asset_url"] = asset_url
    if variants:
        d["variants"] = variants
    return d


def _note(i, name, price, rarity, colors, anim, *, effect=None, collection="featured",
          token_exclusive=False, token_redeemable=True, asset_url=None, particle=None):
    style = {"bubble": colors, "anim": anim, "effect": effect or i}
    if particle:
        style["particle"] = particle
    d = {"id": i, "kind": "note_decor", "ui_kind": "note_decor", "name": name, "price": price, "rarity": rarity,
         "collection": collection, "token_exclusive": token_exclusive, "token_redeemable": token_redeemable,
         "style": style}
    if asset_url:
        d["asset_url"] = asset_url
    return d


def _banner(i, name, price, rarity, colors, anim, *, ui_kind="banner", effect=None, collection="featured",
            token_exclusive=False, token_redeemable=True, asset_url=None, particle=None):
    style = {"gradient": colors, "aspect": "16:5", "anim": anim, "effect": effect or i}
    if particle:
        style["particle"] = particle
    d = {"id": i, "kind": "banner", "ui_kind": ui_kind, "name": name, "price": price, "rarity": rarity,
         "collection": collection, "token_exclusive": token_exclusive, "token_redeemable": token_redeemable,
         "style": style}
    if asset_url:
        d["asset_url"] = asset_url
    return d


def _bundle(i, name, price, rarity, items, *, collection="featured", token_exclusive=False,
            token_redeemable=True, subtitle=None):
    return {"id": i, "kind": "bundle", "ui_kind": "bundle", "name": name, "price": price, "rarity": rarity,
            "bundle_items": items, "collection": collection, "token_exclusive": token_exclusive,
            "token_redeemable": token_redeemable, "subtitle": subtitle or f"Bundle includes {len(items)} items"}


SHOP_CATALOG: list[dict[str, Any]] = [
    # Custom Transparent PNG Avatar Effects (frontend/assets/cosmetics/)
    _avatar("av_obsidian_horns", "Obsidian Kintsugi Horns", 450, "legendary", ["#F59E0B", "#FDE68A", "#18181B"], "pulse",
            effect="obsidian_horns", collection="ink_sakura", token_exclusive=True, token_redeemable=True,
            asset_url="assets/cosmetics/3d-stylized-game-ui-avatar-frame-decoration--compl.png", particle="embers"),
    _avatar("av_molten_halo", "Molten Obsidian Halo", 480, "legendary", ["#F59E0B", "#FB923C", "#27272A"], "float",
            effect="molten_halo", collection="cosmic", token_exclusive=True, token_redeemable=True,
            asset_url="assets/cosmetics/3d-stylized-game-ui-avatar-frame-decoration--compl (1).png", particle="embers"),
    _avatar("av_cyber_kitsune", "Cyber Kitsune Blades", 390, "epic", ["#FF2E93", "#38BDF8", "#94A3B8"], "pulse",
            effect="cyber_kitsune", collection="cosmic", token_exclusive=True, token_redeemable=True,
            asset_url="assets/cosmetics/high-detail-2d-3d-hybrid-game-cosmetic-avatar-bord.png", particle="stardust"),
    _avatar("av_crimson_scythe", "Crimson Mecha Scythe", 360, "epic", ["#FB7185", "#38BDF8", "#E2E8F0"], "float",
            effect="crimson_scythe", collection="ink_sakura", token_exclusive=False, token_redeemable=True,
            asset_url="assets/cosmetics/high-detail-2d-3d-hybrid-game-cosmetic-avatar-bord (1).png", particle="sakura"),

    # Custom PNG Nameplates (frontend/assets/cosmetics/, stored in banner_id)
    _banner("np_azure_koi", "Azure Koi Ripples", 360, "epic", ["#091426", "#38BDF8", "#FB7185"], "drift",
            ui_kind="nameplate", effect="np_azure_koi", collection="world", token_exclusive=True, token_redeemable=True,
            asset_url="assets/cosmetics/wide-horizontal-chat-nameplate-ui-banner--clean-de.png", particle="stardust"),
    _banner("np_sakura_koi", "Sakura Koi Trio", 420, "legendary", ["#0B1520", "#FB7185", "#67E8F9"], "drift",
            ui_kind="nameplate", effect="np_sakura_koi", collection="ink_sakura", token_exclusive=True, token_redeemable=True,
            asset_url="assets/cosmetics/wide-horizontal-chat-nameplate-ui-banner--clean-de (1).png", particle="sakura"),
    _banner("np_crimson_raven", "Crimson Moon Raven", 440, "legendary", ["#121318", "#F97316", "#EF4444"], "shine",
            ui_kind="nameplate", effect="np_crimson_raven", collection="cosmic", token_exclusive=True, token_redeemable=True,
            asset_url="assets/cosmetics/wide-horizontal-chat-nameplate-ui-banner--smooth-d.png", particle="embers"),
    _banner("np_eclipse_crow", "Eclipse Ember Crow", 380, "epic", ["#0F1118", "#F59E0B", "#E11D48"], "shine",
            ui_kind="nameplate", effect="np_eclipse_crow", collection="world", token_exclusive=False, token_redeemable=True,
            asset_url="assets/cosmetics/wide-horizontal-chat-nameplate-ui-banner--smooth-d (1).png", particle="embers"),

    # Featured / High-craft Note Effects (animated 24h Note thought-cloud borders + corner SVGs)
    _note("nt_celestial_frost", "Celestial Frost Aura", 220, "epic", ["#38BDF8", "#E0F2FE", "#818CF8"], "frost",
          effect="celestial_frost", collection="cosmic", token_exclusive=True, token_redeemable=True, particle="stardust"),
    _note("nt_coral_neon", "Coral Neon Pulse", 200, "epic", ["#FF2E93", "#FB7185", "#38BDF8"], "pulse",
          effect="coral_neon", collection="ink_sakura", token_exclusive=True, token_redeemable=True, particle="sakura"),
    _note("nt_golden_starlight", "Golden Starlight Drift", 260, "legendary", ["#FDE68A", "#F59E0B", "#FFFBEB"], "shine",
          effect="golden_starlight", collection="cosmic", token_exclusive=True, token_redeemable=True, particle="stardust"),
    _note("nt_cyber_glitch", "Cyber Glitch Frame", 240, "epic", ["#22D3EE", "#FF2E93", "#A855F7"], "glitch",
          effect="cyber_glitch", collection="world", token_exclusive=False, token_redeemable=True, particle="embers"),

    # Featured / High-craft Avatar Effects
    _avatar("av_rose_bearer", "Rose Bearer", 320, "epic", ["#FF8EC6", "#FF4D8D"], "pulse",
            effect="rose_bearer", collection="cozy_fantasy",
            variants=[
                {"id": "pink", "label": "Pink", "swatch": "#FF98C3", "colors": ["#FF98C3", "#FF4D8D"]},
                {"id": "blue", "label": "Blue", "swatch": "#8AA8FF", "colors": ["#8AA8FF", "#5865F2"]},
            ]),
    _avatar("av_sakura_ink", "Sakura Ink", 380, "legendary", ["#111318", "#FF9EC4", "#FFFFFF"], "spin",
            effect="sakura_ink", collection="ink_sakura", token_exclusive=True, particle="sakura"),
    _avatar("av_infinite_swirl", "Infinite Swirl", 420, "legendary", ["#A855F7", "#38BDF8", "#EC4899"], "spin",
            effect="infinite_swirl", collection="cosmic", token_exclusive=True, particle="stardust"),
    _avatar("av_magic_mists", "Magic Mists", 360, "epic", ["#34D399", "#38BDF8", "#818CF8"], "spin",
            effect="magic_mists", collection="cosmic", token_exclusive=True, particle="stardust"),
    _avatar("av_star_chart", "Star Chart", 340, "epic", ["#FDE68A", "#6366F1", "#A855F7"], "shine",
            effect="star_chart", collection="cosmic", particle="stardust"),
    _avatar("av_dark_roses", "Dark Roses", 290, "epic", ["#9333EA", "#C084FC", "#1E1B4B"], "pulse",
            effect="dark_roses", collection="cosmic",
            variants=[
                {"id": "purple", "label": "Violet", "swatch": "#9333EA", "colors": ["#9333EA", "#C084FC"]},
                {"id": "crimson", "label": "Crimson", "swatch": "#E11D48", "colors": ["#E11D48", "#FB7185"]},
                {"id": "frost", "label": "Frost", "swatch": "#94A3B8", "colors": ["#94A3B8", "#E2E8F0"]},
                {"id": "sky", "label": "Cobalt", "swatch": "#3B82F6", "colors": ["#3B82F6", "#93C5FD"]},
            ]),
    _avatar("av_neon_cat", "Neon Cat Hoodie", 310, "epic", ["#22C55E", "#38BDF8", "#A855F7"], "pulse",
            effect="neon_cat", collection="neon_cyber",
            variants=[
                {"id": "neon", "label": "Acid", "swatch": "#4ADE80", "colors": ["#4ADE80", "#38BDF8"]},
                {"id": "cyan", "label": "Cyber", "swatch": "#22D3EE", "colors": ["#22D3EE", "#818CF8"]},
                {"id": "pink", "label": "Bubblegum", "swatch": "#F472B6", "colors": ["#F472B6", "#A855F7"]},
            ]),
    _avatar("av_mooncaps", "Mooncaps", 220, "rare", ["#F472B6", "#38BDF8"], "pulse",
            effect="mooncaps", collection="cozy_fantasy",
            variants=[
                {"id": "pink", "label": "Glow Pink", "swatch": "#F472B6", "colors": ["#F472B6", "#FB7185"]},
                {"id": "blue", "label": "Glow Blue", "swatch": "#38BDF8", "colors": ["#38BDF8", "#818CF8"]},
            ]),
    _avatar("av_lover_autumn", "Lover Girl Autumn", 240, "rare", ["#FB7185", "#F9A8D4", "#FDBA74"], "pulse",
            effect="lover_autumn", collection="cozy_fantasy", particle="sakura"),
    _avatar("av_snow_flurries", "Snow Flurries", 210, "rare", ["#BAE6FD", "#E0F2FE", "#60A5FA"], "spin",
            effect="snow_flurries", collection="winter", particle="stardust"),
    # Classic 12 avatar decors (kept for backward compatibility)
    _avatar("av_cute_cat", "Cat Ears & Whiskers", 120, "common", ["#3F3F46", "#F9A8D4"], "none", effect="cute_cat"),
    _avatar("av_cute_bunny", "Cyber Bunny Ears", 160, "rare", ["#A5B4FC", "#F0ABFC"], "none", effect="cute_bunny"),
    _avatar("av_cute_cloud", "Cloud Halo", 140, "common", ["#FDE68A", "#FFFFFF"], "float", effect="cute_cloud"),
    _avatar("av_cute_blush", "Pixel Blush & Sparkles", 90, "common", ["#FB7185", "#FDE68A"], "none", effect="cute_blush"),
    _avatar("av_cute_petals", "Sakura Petals", 150, "rare", ["#F9A8D4", "#FBCFE8"], "float", effect="cute_petals"),
    _avatar("av_sky_halo", "Sky Halo", 60, "common", ["#38BDF8", "#FFFFFF"], "none", collection="neon_cyber"),
    _avatar("av_neon_ring", "Neon Ring", 90, "common", ["#38BDF8", "#FF3B6B"], "spin", collection="neon_cyber"),
    _avatar("av_frost", "Frost Edge", 120, "common", ["#E0F2FE", "#7DD3FC"], "pulse", collection="winter"),
    _avatar("av_ember", "Ember Ring", 150, "rare", ["#F97316", "#FACC15"], "pulse", collection="neon_cyber", particle="embers"),
    _avatar("av_aurora", "Aurora", 180, "rare", ["#34D399", "#38BDF8", "#A78BFA"], "spin", collection="cosmic"),
    _avatar("av_circuit", "Circuit Trace", 200, "rare", ["#22D3EE", "#0EA5E9"], "trace", collection="neon_cyber"),
    _avatar("av_orbit", "Orbit", 240, "rare", ["#FFFFFF", "#38BDF8"], "orbit", collection="cosmic"),
    _avatar("av_glitch", "Glitch Grid", 280, "epic", ["#FF3B6B", "#38BDF8"], "glitch", collection="neon_cyber"),
    _avatar("av_pulse_wave", "Pulse Wave", 320, "epic", ["#38BDF8", "#0284C7"], "wave", collection="neon_cyber"),
    _avatar("av_prism", "Prism", 400, "epic", ["#F472B6", "#38BDF8", "#FACC15"], "spin", collection="cosmic"),
    _avatar("av_royal_gold", "Royal Gold", 500, "legendary", ["#FDE68A", "#F59E0B"], "shine", collection="cosmic", particle="stardust"),
    _avatar("av_void_rift", "Void Rift", 650, "legendary", ["#7C3AED", "#000000", "#38BDF8"], "rift", collection="cosmic", particle="stardust"),
    # Classic note bubble decors (apply to the 24h Note bubble)
    _note("nt_soft_glow", "Soft Glow", 40, "common", ["#1C202B", "#38BDF8"], "none", collection="cozy_fantasy"),
    _note("nt_glass", "Glass", 60, "common", ["#FFFFFF22", "#FFFFFF66"], "none", collection="winter"),
    _note("nt_neon_outline", "Neon Outline", 90, "common", ["#000000", "#38BDF8"], "pulse", collection="neon_cyber"),
    _note("nt_ripple", "Ripple", 120, "rare", ["#0F1115", "#38BDF8"], "ripple", collection="neon_cyber"),
    _note("nt_circuit", "Circuit Note", 150, "rare", ["#0B1220", "#22D3EE"], "trace", collection="neon_cyber"),
    _note("nt_starfield", "Starfield", 180, "rare", ["#050510", "#FFFFFF"], "twinkle", collection="cosmic"),
    _note("nt_aurora", "Aurora Note", 240, "epic", ["#34D399", "#38BDF8", "#A78BFA"], "drift", collection="cosmic", token_exclusive=True),
    _note("nt_crown", "Crown Note", 360, "legendary", ["#FDE68A", "#F59E0B"], "shine", collection="cozy_fantasy"),
    # Nameplates (stored in banner_id / user_inventory kind='banner', rendered as animated Nameplate rows!)
    _banner("np_middle_east", "Middle East & C. Asia", 280, "epic", ["#1F2937", "#DC2626", "#10B981"], "drift",
            ui_kind="nameplate", effect="np_globe", collection="world"),
    _banner("np_western_europe", "Western Europe", 280, "epic", ["#1E3A8A", "#3B82F6", "#EF4444"], "drift",
            ui_kind="nameplate", effect="np_europe", collection="world"),
    _banner("np_leo", "Leo", 260, "rare", ["#1C1917", "#D97706", "#FACC15"], "shine",
            ui_kind="nameplate", effect="np_leo", collection="cosmic"),
    _banner("np_yule_cat", "Yule Cat", 290, "epic", ["#0F172A", "#1E293B", "#38BDF8"], "drift",
            ui_kind="nameplate", effect="np_yule_cat", collection="winter"),
    _banner("np_magic_mists", "Magic Mists", 340, "epic", ["#064E3B", "#0284C7", "#6366F1"], "drift",
            ui_kind="nameplate", effect="np_magic_mists", collection="cosmic", token_exclusive=True),
    _banner("np_infinite_swirl", "Infinite Swirl", 390, "legendary", ["#1E1B4B", "#9333EA", "#EC4899"], "wave",
            ui_kind="nameplate", effect="np_infinite_swirl", collection="cosmic", token_exclusive=True),
    # 16:5 Profile Banners
    _banner("bn_ink_torii", "Ink Torii", 240, "epic", ["#18181B", "#52525B", "#DC2626"], "drift",
            effect="bn_ink_torii", collection="ink_sakura"),
    _banner("bn_snowed_in", "Snowed In", 200, "rare", ["#0C4A6E", "#0284C7", "#BAE6FD"], "drift",
            effect="bn_snowed_in", collection="winter"),
    _banner("bn_sky_fade", "Sky Fade", 80, "common", ["#38BDF8", "#0284C7"], "none", collection="neon_cyber"),
    _banner("bn_mono_wire", "Mono Wire", 100, "common", ["#0F1115", "#222630", "#8E95A5"], "none", collection="ink_sakura"),
    _banner("bn_midnight_grid", "Midnight Grid", 140, "rare", ["#000000", "#0F172A", "#38BDF8"], "grid", collection="neon_cyber"),
    _banner("bn_sunset_pulse", "Sunset Pulse", 180, "rare", ["#FF3B6B", "#F97316", "#FACC15"], "pulse", collection="cozy_fantasy"),
    _banner("bn_ember_wave", "Ember Wave", 220, "rare", ["#7F1D1D", "#F97316"], "wave", collection="neon_cyber"),
    _banner("bn_aurora_band", "Aurora Band", 300, "epic", ["#34D399", "#38BDF8", "#A78BFA"], "drift", collection="cosmic"),
    _banner("bn_neon_city", "Neon City", 380, "epic", ["#0B1220", "#FF3B6B", "#38BDF8"], "grid", collection="neon_cyber"),
    _banner("bn_royal_dusk", "Royal Dusk", 520, "legendary", ["#1E1B4B", "#7C3AED", "#FDE68A"], "shine", collection="cosmic"),
]
CATALOG_ITEMS = SHOP_CATALOG

SHOP_BUNDLES: list[dict[str, Any]] = [
    _bundle("bd_obsidian_koi", "3pc Obsidian & Koi Bundle", 790, "legendary",
            ["av_obsidian_horns", "np_azure_koi", "nt_golden_starlight"],
            collection="ink_sakura", token_exclusive=True),
    _bundle("bd_crimson_kitsune", "3pc Cyber Kitsune & Raven", 780, "legendary",
            ["av_cyber_kitsune", "np_crimson_raven", "nt_cyber_glitch"],
            collection="cosmic", token_exclusive=True),
    _bundle("bd_etched_ink", "Etched in Ink Bundle", 520, "legendary", ["av_sakura_ink", "bn_ink_torii"],
            collection="ink_sakura", token_exclusive=True),
    _bundle("bd_infinite_swirl", "3pc Infinite Swirl Bundle", 680, "legendary", ["av_infinite_swirl", "np_infinite_swirl", "nt_aurora"],
            collection="cosmic", token_exclusive=True),
    _bundle("bd_snow_cozy", "3pc Winter Cozy Bundle", 540, "epic", ["av_snow_flurries", "np_yule_cat", "bn_snowed_in"],
            collection="winter"),
    _bundle("bd_celestial", "3pc Starlight Bundle", 620, "epic", ["av_star_chart", "np_leo", "nt_starfield"],
            collection="cosmic"),
]

PASSES: list[dict[str, Any]] = [
    {"id": "pass_3d", "kind": "premium_pass", "ui_kind": "premium_pass", "name": "3-Day Premium Pass",
     "price": 250, "days": 3, "rarity": "pass", "token_exclusive": True, "token_redeemable": True, "collection": "token_shop"},
    {"id": "pass_7d", "kind": "premium_pass", "ui_kind": "premium_pass", "name": "7-Day Premium Pass",
     "price": 500, "days": 7, "rarity": "pass", "token_exclusive": True, "token_redeemable": True, "collection": "token_shop"},
]

ITEMS: dict[str, dict[str, Any]] = {i["id"]: i for i in SHOP_CATALOG + SHOP_BUNDLES + PASSES}
SLOT_COLUMN = {"avatar_decor": "avatar_decor_id", "note_decor": "note_decor_id", "banner": "banner_id"}

GIFTS: dict[str, dict[str, Any]] = {
    "spark": {"id": "spark", "name": "Spark", "orbs": 10, "tier": 1},
    "neon_heart": {"id": "neon_heart", "name": "Neon Heart", "orbs": 50, "tier": 2},
    "cyber_rocket": {"id": "cyber_rocket", "name": "Cyber Rocket", "orbs": 200, "tier": 3},
    "loka_crown": {"id": "loka_crown", "name": "Loka Crown", "orbs": 500, "tier": 4},
}

# Top-up bundles (INR). `orbs` is what lands in paid_orbs (bonus included).
BUNDLES: dict[str, dict[str, Any]] = {
    "orb_100": {"id": "orb_100", "inr": 49, "orbs": 100, "bonus": 0},
    "orb_550": {"id": "orb_550", "inr": 249, "orbs": 550, "bonus": 50},
    "orb_1200": {"id": "orb_1200", "inr": 499, "orbs": 1200, "bonus": 200},
    "orb_2600": {"id": "orb_2600", "inr": 999, "orbs": 2600, "bonus": 600},
    "orb_7000": {"id": "orb_7000", "inr": 2499, "orbs": 7000, "bonus": 2000},
}

# Quests. `period`: daily | weekly | streak. Units: seconds of watch time, counts, or days.
QUESTS: list[dict[str, Any]] = [
    {"id": "sp_creator_spotlight", "title": "Watch today's featured video for 30s", "tag": "CREATOR SPOTLIGHT QUEST",
     "promoter": "LokaChat", "ends": "Ends 12/14", "cta": "Open Reels", "period": "daily", "target": 30, "unit": "seconds",
     "reward": 200, "spotlight": True, "cover": "spotlight_neon"},
    {"id": "sp_arcade_drop", "title": "Watch the arcade preview for 30s", "tag": "ARCADE DROP QUEST",
     "promoter": "LokaChat Studio", "ends": "Ends 12/20", "cta": "Play Now", "period": "daily", "target": 30, "unit": "seconds",
     "reward": 200, "spotlight": True, "cover": "spotlight_arcade"},
    {"id": "d_watch_video", "title": "Watch 10 minutes of videos", "tag": "DAILY VIDEO QUEST",
     "promoter": "LokaChat", "ends": "Resets daily", "cta": "Watch Now", "period": "daily", "target": 600, "unit": "seconds", "reward": 40},
    {"id": "d_watch_live", "title": "Watch 10 minutes of Live", "tag": "LIVE STREAM QUEST",
     "promoter": "LokaChat Live", "ends": "Resets daily", "cta": "Join Live", "period": "daily", "target": 600, "unit": "seconds", "reward": 50},
    {"id": "d_scroll_reels", "title": "Scroll 15 Reels", "tag": "REELS DISCOVERY",
     "promoter": "LokaChat", "ends": "Resets daily", "cta": "Browse Reels", "period": "daily", "target": 15, "unit": "count", "reward": 30},
    {"id": "d_post_note", "title": "Share a 24h Note with friends", "tag": "SOCIAL NOTE QUEST",
     "promoter": "LokaChat", "ends": "Resets daily", "cta": "Leave Note", "period": "daily", "target": 1, "unit": "count", "reward": 20},
    {"id": "d_send_chats", "title": "Send 10 chat messages", "tag": "CHAT STREAK QUEST",
     "promoter": "LokaChat", "ends": "Resets daily", "cta": "Open Chats", "period": "daily", "target": 10, "unit": "count", "reward": 30},
    {"id": "w_watch_60", "title": "Watch 60 minutes of videos or Live this week", "tag": "WEEKLY MARATHON",
     "promoter": "LokaChat", "ends": "Resets Monday", "cta": "Explore", "period": "weekly", "target": 3600, "unit": "seconds", "reward": 150},
    {"id": "w_streak_7", "title": "Daily Check-In Streak", "tag": "STREAK MILESTONE",
     "promoter": "LokaChat", "ends": "7-day cycle", "cta": "Keep Going", "period": "streak", "target": 7, "unit": "days", "reward": 200},
]
QUEST_BY_ID = {q["id"]: q for q in QUESTS}

# Live ids come from v26 and I do not know its table names here, so these are probed defensively.
LIVE_SOURCES = ("live_streams", "live_sessions", "lives", "live_rooms", "posts")
OWNER_COLS = ("host_id", "creator_id", "user_id", "author_id")


# ------------------------------------------------------------------ small utils
import uuid
def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat()


def _parse(v: Any) -> Optional[datetime]:
    if not v:
        return None
    if isinstance(v, datetime):
        return v if v.tzinfo else v.replace(tzinfo=timezone.utc)
    try:
        d = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def _local_now() -> datetime:
    return _now().astimezone(TZ)


def _day_key(dt: Optional[datetime] = None) -> str:
    return (dt or _local_now()).date().isoformat()


def _week_key(dt: Optional[datetime] = None) -> str:
    y, w, _ = (dt or _local_now()).isocalendar()
    return f"{y}-W{w:02d}"


def _day_start_utc() -> datetime:
    n = _local_now()
    return n.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)


def _next_reset(period: str) -> str:
    n = _local_now()
    start = n.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "weekly":
        nxt = start + timedelta(days=7 - n.weekday())
    else:
        nxt = start + timedelta(days=1)
    return _iso(nxt.astimezone(timezone.utc))


def _truthy(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in ("1", "true", "yes", "on")


def _premium_active(row: dict) -> bool:
    pu = _parse(row.get("premium_until"))
    return bool(pu and pu > _now())


# ------------------------------------------------------------------ request models
class BuyBody(BaseModel):
    item_id: str = Field(min_length=1, max_length=64)


class ChatNameplateBody(BaseModel):
    item_id: Optional[str] = None


class EquipBody(BaseModel):
    item_id: Optional[str] = Field(default=None, max_length=64)       # null + slot = unequip
    slot: Optional[Literal["avatar_decor", "note_decor", "banner", "bundle"]] = None


class CosmeticsBatchBody(BaseModel):
    user_ids: list[str] = Field(min_length=1, max_length=100)


class GiftBody(BaseModel):
    surface: Literal["live", "reel", "video"]
    target_id: str = Field(min_length=1, max_length=64)
    gift_id: str = Field(min_length=1, max_length=32)
    receiver_id: Optional[str] = Field(default=None, max_length=64)  # only used for live when the host cannot be resolved
    client_ref: Optional[str] = Field(default=None, max_length=64)   # idempotency key (a double tap sends it once)


class TopupOrderBody(BaseModel):
    bundle_id: str = Field(min_length=1, max_length=32)


class TopupVerifyBody(BaseModel):
    razorpay_order_id: str = Field(min_length=1, max_length=64)
    razorpay_payment_id: str = Field(min_length=1, max_length=64)
    razorpay_signature: str = Field(min_length=1, max_length=256)


class BeatBody(BaseModel):
    kind: Literal["video", "live", "reel"]
    target_id: Optional[str] = Field(default=None, max_length=64)
    visible: bool = True                                   # document.visibilityState === "visible"
    idle_s: int = Field(default=0, ge=0, le=3600)          # seconds since the last touch / scroll / key


class ClaimBody(BaseModel):
    quest_id: str = Field(min_length=1, max_length=32)


class EventBody(BaseModel):
    event: Literal["note_posted", "chat_sent"]


class SpotlightBody(BaseModel):
    quest_id: str = Field(min_length=1, max_length=64)
    watched_seconds: int = Field(default=30, ge=1, le=300)


# ------------------------------------------------------------------ router
def build_router(h) -> APIRouter:
    router = APIRouter(prefix="/v27", tags=["v27-orbs"])
    cur = h.current_user
    T = h.table

    def ex(qb) -> list[dict]:
        return qb.execute().data or []

    USER_COLS = "id,earned_orbs,paid_orbs,creator_earnings_paise,premium_until,avatar_decor_id,note_decor_id,banner_id"

    # -------------------------------------------------------------- wallet core
    def get_row(uid: str) -> dict:
        r = ex(T("users").select(USER_COLS).eq("id", uid).limit(1))
        if not r:
            raise HTTPException(404, "User not found")
        return r[0]

    def mutate(uid: str, fn) -> tuple[dict, dict]:
        """Compare-and-swap update of the wallet columns. fn(row) -> patch dict (or raises HTTPException).
        Returns (row_before, row_after)."""
        for attempt in range(12):
            row = get_row(uid)
            patch = fn(row)
            done = ex(
                T("users").update(patch).eq("id", uid)
                .eq("earned_orbs", row["earned_orbs"]).eq("paid_orbs", row["paid_orbs"])
                .eq("creator_earnings_paise", row["creator_earnings_paise"])
            )
            if done:
                return row, done[0]
            time.sleep(0.02 + random.random() * 0.06 * (attempt + 1))
        raise HTTPException(409, "Wallet is busy, please try again")

    def spend(uid: str, cost: int, extra=None) -> tuple[int, int, dict]:
        """Spend earned_orbs first, then paid_orbs. extra(row) may add more columns to the patch."""
        used: dict[str, int] = {}

        def fn(row):
            e, p = int(row["earned_orbs"]), int(row["paid_orbs"])
            if e + p < cost:
                raise HTTPException(402, "Not enough Tokens")
            use_e = min(e, cost)
            use_p = cost - use_e
            used["e"], used["p"] = use_e, use_p
            patch = {"earned_orbs": e - use_e, "paid_orbs": p - use_p}
            if extra:
                patch.update(extra(row))
            return patch

        _, after = mutate(uid, fn)
        return used["e"], used["p"], after

    def credit(uid: str, earned: int = 0, paid: int = 0, paise: int = 0) -> dict:
        def fn(row):
            return {"earned_orbs": int(row["earned_orbs"]) + earned,
                    "paid_orbs": int(row["paid_orbs"]) + paid,
                    "creator_earnings_paise": int(row["creator_earnings_paise"]) + paise}

        return mutate(uid, fn)[1]

    def ledger(uid: str, reason: str, earned: int = 0, paid: int = 0, paise: int = 0, ref: Optional[str] = None, meta: Optional[dict] = None):
        try:
            ex(T("orb_ledger").insert({"user_id": uid, "delta_earned": earned, "delta_paid": paid, "delta_paise": paise,
                                       "reason": reason, "ref": ref, "meta": meta or {}}))
        except Exception:
            log.exception("orb_ledger insert failed (%s %s)", uid, reason)

    def wallet_shape(row: dict) -> dict:
        e, p = int(row["earned_orbs"]), int(row["paid_orbs"])
        active = _premium_active(row)
        return {
            "balance": e + p,                       # the UI shows ONE number
            "earned_orbs": e, "paid_orbs": p,       # breakdown, for a details view only
            "creator_earnings_paise": int(row["creator_earnings_paise"]),
            "premium": {"active": active, "until": row.get("premium_until") if active else None,
                        "multiplier": PREMIUM_MULTIPLIER if active else 1.0},
            "equipped": {"avatar_decor_id": row.get("avatar_decor_id"), "note_decor_id": row.get("note_decor_id"),
                         "banner_id": row.get("banner_id")},
        }

    # -------------------------------------------------------------- GET /wallet
    @router.get("/wallet")
    def wallet(ledger_limit: int = Query(0, ge=0, le=50), user: dict = Depends(cur)):
        out = wallet_shape(get_row(user["id"]))
        if ledger_limit:
            out["ledger"] = ex(T("orb_ledger").select("id,delta_earned,delta_paid,delta_paise,reason,ref,created_at")
                               .eq("user_id", user["id"]).order("created_at", desc=True).limit(ledger_limit))
        return out

    # -------------------------------------------------------------- shop
    def owned_ids(uid: str) -> set[str]:
        return {r["item_id"] for r in ex(T("user_inventory").select("item_id").eq("user_id", uid))}

    @router.get("/shop/catalog")
    def shop_catalog(user: dict = Depends(cur)):
        row = get_row(user["id"])
        owned = owned_ids(user["id"])
        eq = {row.get("avatar_decor_id"), row.get("note_decor_id"), row.get("banner_id")}
        items = []
        for it in SHOP_CATALOG + SHOP_BUNDLES + PASSES:
            d = dict(it)
            if it["kind"] == "bundle":
                bids = it.get("bundle_items") or []
                d["owned"] = bool(bids) and all(bid in owned for bid in bids)
                d["equipped"] = bool(bids) and all(bid in eq for bid in bids)
            else:
                d["owned"] = it["id"] in owned
                d["equipped"] = it["id"] in eq
            items.append(d)
        return {"items": items, "gifts": list(GIFTS.values()), "wallet": wallet_shape(row),
                "kinds": ["bundle", "avatar_decor", "nameplate", "note_decor", "banner", "premium_pass"]}

    @router.post("/shop/buy")
    def shop_buy(body: BuyBody, user: dict = Depends(cur)):
        uid = user["id"]
        item = ITEMS.get(body.item_id)
        if not item:
            raise HTTPException(404, "Unknown item")
        price = int(item["price"])

        if item["kind"] == "premium_pass":
            days = int(item["days"])

            def extra(row):                        # stackable: extends from the later of now / current expiry
                cur_until = _parse(row.get("premium_until"))
                base = cur_until if (cur_until and cur_until > _now()) else _now()
                return {"premium_until": _iso(base + timedelta(days=days))}

            use_e, use_p, after = spend(uid, price, extra)
            ledger(uid, "pass", -use_e, -use_p, 0, item["id"], {"days": days})
            return {"ok": True, "item": item["id"], "wallet": wallet_shape(after)}

        owned = owned_ids(uid)
        if item["kind"] == "bundle":
            bids = [bid for bid in (item.get("bundle_items") or []) if bid in ITEMS]
            if not bids or all(bid in owned for bid in bids):
                raise HTTPException(409, "You already own all items in this bundle")
            use_e, use_p, after = spend(uid, price)
            inserted: list[str] = []
            try:
                for bid in bids:
                    if bid in owned:
                        continue
                    sub = ITEMS[bid]
                    ex(T("user_inventory").insert({"user_id": uid, "item_id": sub["id"], "kind": sub["kind"]}))
                    inserted.append(sub["id"])
            except Exception:
                log.exception("bundle inventory insert failed, refunding %s %s", uid, item["id"])
                for iid in inserted:
                    try:
                        ex(T("user_inventory").delete().eq("user_id", uid).eq("item_id", iid))
                    except Exception:
                        pass
                after = credit(uid, use_e, use_p)
                ledger(uid, "refund", use_e, use_p, 0, item["id"])
                raise HTTPException(500, "Purchase failed, your Tokens were refunded")
            ledger(uid, "shop_buy", -use_e, -use_p, 0, item["id"], {"bundle_items": inserted})
            return {"ok": True, "item": item["id"], "wallet": wallet_shape(after)}

        if item["id"] in owned:
            raise HTTPException(409, "You already own this item")
        use_e, use_p, after = spend(uid, price)
        try:
            ex(T("user_inventory").insert({"user_id": uid, "item_id": item["id"], "kind": item["kind"]}))
        except Exception:
            log.exception("inventory insert failed, refunding %s %s", uid, item["id"])
            after = credit(uid, use_e, use_p)
            ledger(uid, "refund", use_e, use_p, 0, item["id"])
            raise HTTPException(500, "Purchase failed, your Tokens were refunded")
        ledger(uid, "shop_buy", -use_e, -use_p, 0, item["id"])
        return {"ok": True, "item": item["id"], "wallet": wallet_shape(after)}

    @router.post("/shop/equip")
    def shop_equip(body: EquipBody, user: dict = Depends(cur)):
        uid = user["id"]
        if body.item_id is None:
            if not body.slot:
                raise HTTPException(422, "slot is required to unequip")
            if body.slot == "bundle":
                patch = {col: None for col in SLOT_COLUMN.values()}
            else:
                patch = {SLOT_COLUMN[body.slot]: None}
            ex(T("users").update(patch).eq("id", uid))
            return {"ok": True, "wallet": wallet_shape(get_row(uid))}
        item = ITEMS.get(body.item_id)
        if not item:
            raise HTTPException(404, "Unknown cosmetic")
        owned = owned_ids(uid)
        if item["kind"] == "bundle":
            bids = [bid for bid in (item.get("bundle_items") or []) if bid in ITEMS and ITEMS[bid]["kind"] in SLOT_COLUMN]
            if not bids or any(bid not in owned for bid in bids):
                raise HTTPException(403, "You do not own this bundle")
            patch = {SLOT_COLUMN[ITEMS[bid]["kind"]]: bid for bid in bids}
            ex(T("users").update(patch).eq("id", uid))
            return {"ok": True, "wallet": wallet_shape(get_row(uid))}
        if item["kind"] not in SLOT_COLUMN:
            raise HTTPException(404, "Unknown cosmetic")
        if body.slot and body.slot != item["kind"]:
            raise HTTPException(422, "Item does not fit that slot")
        if body.item_id not in owned:
            raise HTTPException(403, "You do not own this item")
        ex(T("users").update({SLOT_COLUMN[item["kind"]]: item["id"]}).eq("id", uid))
        return {"ok": True, "wallet": wallet_shape(get_row(uid))}

    def cosmetics_batch_impl(body: CosmeticsBatchBody) -> dict:
        ids = [i for i in dict.fromkeys(body.user_ids) if isinstance(i, str) and 0 < len(i) <= 64]
        if not ids:
            return {"users": {}}
        data = ex(T("users").select("id,avatar_decor_id,note_decor_id,banner_id,premium_until").in_("id", ids))
        out = {}
        for r in data:
            out[r["id"]] = {"avatar_decor_id": r.get("avatar_decor_id"), "note_decor_id": r.get("note_decor_id"),
                            "banner_id": r.get("banner_id"), "premium": _premium_active(r)}
        return {"users": out}

    @router.post("/users/cosmetics-batch")
    def cosmetics_batch(body: CosmeticsBatchBody, user: dict = Depends(cur)):
        return cosmetics_batch_impl(body)

    @router.post("/shop/cosmetics-batch")                # alias: same handler under /shop
    def cosmetics_batch_alias(body: CosmeticsBatchBody, user: dict = Depends(cur)):
        return cosmetics_batch_impl(body)

    # -------------------------------------------------------------- group / channel nameplates
    def my_chats(uid: str, only: Optional[list] = None) -> list[tuple[dict, bool]]:
        """(conversation, can_manage) for the groups/channels this user belongs to."""
        q = T("conversation_members").select("*").eq("user_id", uid)
        if only is not None:
            q = q.in_("conversation_id", only)
        roles = {m["conversation_id"]: str(m.get("role") or "").lower() for m in ex(q)}
        if not roles:
            return []
        convs = ex(T("conversations").select("*").in_("id", list(roles)))
        return [(c, roles[c["id"]] in ("owner", "admin")
                 or uid in (c.get("owner_id"), c.get("created_by"), c.get("creator_id")))
                for c in convs if c.get("type") in ("group", "channel")]

    def valid_uuids(values) -> list[str]:
        out = []
        for v in values:
            try:
                out.append(str(uuid.UUID(str(v))))
            except ValueError:
                continue
        return list(dict.fromkeys(out))[:100]

    @router.get("/chats/manageable")
    def manageable_chats(user: dict = Depends(cur)):
        return {"chats": [{"id": c["id"], "type": c["type"], "title": c.get("title") or "", "banner_id": c.get("banner_id")}
                          for c, can in my_chats(user["id"]) if can]}

    @router.post("/chats/nameplates")
    def chat_nameplates(body: dict, user: dict = Depends(cur)):
        ids = valid_uuids(body.get("conversation_ids") or [])
        if not ids:
            return {"chats": {}}
        return {"chats": {c["id"]: c.get("banner_id") for c, _ in my_chats(user["id"], ids)}}

    @router.post("/chats/{conversation_id}/nameplate")
    def set_chat_nameplate(conversation_id: str, body: ChatNameplateBody, user: dict = Depends(cur)):
        uid = user["id"]
        ids = valid_uuids([conversation_id])
        found = my_chats(uid, ids) if ids else []
        if not found:
            raise HTTPException(404, "Conversation not found")
        if not found[0][1]:
            raise HTTPException(403, "Only admins can do that")
        if body.item_id is not None:
            item = ITEMS.get(body.item_id)
            if not item or item["kind"] != "banner" or not (item.get("ui_kind") == "nameplate" or item.get("asset_url")):
                raise HTTPException(422, "That item is not a nameplate")
            if body.item_id not in owned_ids(uid):
                raise HTTPException(403, "You do not own this item")
        ex(T("conversations").update({"banner_id": body.item_id}).eq("id", ids[0]))
        return {"ok": True, "banner_id": body.item_id}

    # -------------------------------------------------------------- gifts
    def owner_of(row: dict) -> Optional[str]:
        for c in OWNER_COLS:
            if row.get(c):
                return str(row[c])
        return None

    def resolve_receiver(body: GiftBody) -> str:
        if body.surface in ("reel", "video"):
            r = ex(T("posts").select("*").eq("id", body.target_id).limit(1))
            if not r:
                raise HTTPException(404, "Post not found")
            fmt = r[0].get("format")
            if fmt and fmt in ("reel", "video") and fmt != body.surface:
                raise HTTPException(422, f"That post is a {fmt}, not a {body.surface}")
            owner = owner_of(r[0])
            if not owner:
                raise HTTPException(500, "Could not find the creator of this post")
            return owner
        for tname in LIVE_SOURCES:                          # live
            try:
                r = ex(T(tname).select("*").eq("id", body.target_id).limit(1))
            except Exception:
                continue
            if r and owner_of(r[0]):
                return owner_of(r[0])  # type: ignore[return-value]
        if body.receiver_id:                                 # fallback until the v26 live table is wired in LIVE_SOURCES
            if not ex(T("users").select("id").eq("id", body.receiver_id).limit(1)):
                raise HTTPException(404, "Host not found")
            return body.receiver_id
        raise HTTPException(404, "Live stream not found")

    @router.get("/gifts/catalog")
    def gifts_catalog(user: dict = Depends(cur)):
        return {"gifts": list(GIFTS.values())}

    @router.post("/gifts/send")
    def gifts_send(body: GiftBody, user: dict = Depends(cur)):
        uid = user["id"]
        gift = GIFTS.get(body.gift_id)
        if not gift:
            raise HTTPException(404, "Unknown gift")
        if body.client_ref:
            dup = ex(T("post_gifts").select("id").eq("sender_id", uid).eq("client_ref", body.client_ref).limit(1))
            if dup:
                return {"ok": True, "duplicate": True, "wallet": wallet_shape(get_row(uid))}
        receiver = resolve_receiver(body)
        if receiver == uid:
            raise HTTPException(400, "You cannot gift yourself")
        cost = int(gift["orbs"])
        use_e, use_p, after = spend(uid, cost)
        paise = use_p * CREATOR_PAISE_PER_PAID_ORB          # paid orbs -> cash earnings, earned orbs -> orbs
        try:
            credit(receiver, earned=use_e, paise=paise)
        except Exception:
            log.exception("gift credit failed, refunding sender %s", uid)
            after = credit(uid, use_e, use_p)
            ledger(uid, "refund", use_e, use_p, 0, gift["id"])
            raise HTTPException(500, "Gift failed, your Orbs were refunded")
        try:
            ex(T("post_gifts").insert({"sender_id": uid, "receiver_id": receiver, "surface": body.surface,
                                       "target_id": body.target_id, "gift_id": gift["id"], "orbs": cost,
                                       "earned_part": use_e, "paid_part": use_p, "creator_paise": paise,
                                       "client_ref": body.client_ref}))
        except Exception:
            log.exception("post_gifts insert failed")
        meta = {"surface": body.surface, "target": body.target_id}
        ledger(uid, "gift_sent", -use_e, -use_p, 0, gift["id"], meta)
        ledger(receiver, "gift_received", use_e, 0, paise, gift["id"], meta)
        return {"ok": True, "gift": gift, "split": {"earned": use_e, "paid": use_p, "creator_paise": paise},
                "wallet": wallet_shape(after)}

    # -------------------------------------------------------------- top-ups (Razorpay / UPI)
    def rzp_call(path: str, payload: dict) -> dict:
        key, sec = os.getenv("RAZORPAY_KEY_ID"), os.getenv("RAZORPAY_KEY_SECRET")
        if not key or not sec:
            raise HTTPException(503, "Payments are not configured yet")
        req = urllib.request.Request(
            "https://api.razorpay.com/v1/" + path, data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json",
                     "Authorization": "Basic " + base64.b64encode(f"{key}:{sec}".encode()).decode()})
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                return json.loads(resp.read())
        except urllib.error.HTTPError as e:
            log.error("razorpay %s -> %s %s", path, e.code, e.read()[:300])
            raise HTTPException(502, "Payment provider rejected the request")
        except Exception:
            log.exception("razorpay call failed")
            raise HTTPException(502, "Payment provider is unreachable")

    def settle_topup(order_id: str, payment_id: str, amount_paise: Optional[int] = None) -> Optional[dict]:
        """Credit a paid order exactly once. Returns the order, or None when it was already settled / unknown."""
        r = ex(T("topup_orders").select("*").eq("razorpay_order_id", order_id).limit(1))
        if not r:
            return None
        order = r[0]
        if amount_paise is not None and int(amount_paise) != int(order["amount_paise"]):
            log.error("topup amount mismatch for %s", order_id)
            return None
        won = ex(T("topup_orders").update({"status": "paid", "payment_id": payment_id, "paid_at": _iso(_now())})
                 .eq("razorpay_order_id", order_id).eq("status", "created"))
        if not won:
            return None
        try:
            credit(order["user_id"], paid=int(order["orbs"]))
        except Exception:
            ex(T("topup_orders").update({"status": "created", "payment_id": None, "paid_at": None})
               .eq("razorpay_order_id", order_id))
            raise
        ledger(order["user_id"], "topup", 0, int(order["orbs"]), 0, order_id,
               {"bundle": order["bundle_id"], "inr": int(order["amount_paise"]) // 100})
        return order

    @router.get("/topup/bundles")
    def topup_bundles(user: dict = Depends(cur)):
        return {"bundles": list(BUNDLES.values()), "currency": "INR",
                "key_id": os.getenv("RAZORPAY_KEY_ID") or None, "test_mode": _truthy("ORBS_DEV_MODE") or _truthy("BILLING_DEV_MODE")}

    @router.post("/topup/order")
    def topup_order(body: TopupOrderBody, user: dict = Depends(cur)):
        b = BUNDLES.get(body.bundle_id)
        if not b:
            raise HTTPException(404, "Unknown bundle")
        paise = int(b["inr"]) * 100
        rz = rzp_call("orders", {"amount": paise, "currency": "INR", "receipt": f"orb_{uuid.uuid4().hex[:24]}",
                                 "notes": {"user_id": user["id"], "bundle_id": b["id"]}})
        ex(T("topup_orders").insert({"user_id": user["id"], "bundle_id": b["id"], "razorpay_order_id": rz["id"],
                                     "amount_paise": paise, "orbs": int(b["orbs"]), "status": "created"}))
        return {"order_id": rz["id"], "amount": paise, "currency": "INR", "key_id": os.getenv("RAZORPAY_KEY_ID"), "bundle": b}

    @router.post("/topup/verify")
    def topup_verify(body: TopupVerifyBody, user: dict = Depends(cur)):
        secret = os.getenv("RAZORPAY_KEY_SECRET")
        if not secret:
            raise HTTPException(503, "Payments are not configured yet")
        mine = ex(T("topup_orders").select("razorpay_order_id").eq("razorpay_order_id", body.razorpay_order_id)
                  .eq("user_id", user["id"]).limit(1))
        if not mine:
            raise HTTPException(404, "Order not found")
        expected = hmac.new(secret.encode(), f"{body.razorpay_order_id}|{body.razorpay_payment_id}".encode(),
                            hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, body.razorpay_signature):
            raise HTTPException(400, "Payment signature is invalid")
        done = settle_topup(body.razorpay_order_id, body.razorpay_payment_id)
        return {"ok": True, "already_credited": done is None, "wallet": wallet_shape(get_row(user["id"]))}

    @router.post("/topup/webhook")
    async def topup_webhook(request: Request):
        """Razorpay webhook (payment.captured / order.paid). Covers UPI payments that finish after the app is closed."""
        secret = os.getenv("RAZORPAY_WEBHOOK_SECRET")
        if not secret:
            raise HTTPException(503, "Webhook is not configured")
        raw = await request.body()
        sig = request.headers.get("x-razorpay-signature", "")
        if not hmac.compare_digest(hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest(), sig):
            raise HTTPException(400, "Bad signature")
        try:
            evt = json.loads(raw)
            if evt.get("event") in ("payment.captured", "order.paid"):
                ent = evt["payload"]["payment"]["entity"]
                await run_in_threadpool(settle_topup, ent.get("order_id"), ent.get("id"), ent.get("amount"))
        except (KeyError, ValueError, TypeError):
            log.warning("unusable razorpay webhook payload")
        return {"ok": True}

    @router.post("/topup/test")
    def topup_test(body: TopupOrderBody, user: dict = Depends(cur)):
        """Credits a bundle without payment. Only works when ORBS_DEV_MODE or BILLING_DEV_MODE is set."""
        if not (_truthy("ORBS_DEV_MODE") or _truthy("BILLING_DEV_MODE")):
            raise HTTPException(403, "Test top-ups are disabled")
        b = BUNDLES.get(body.bundle_id)
        if not b:
            raise HTTPException(404, "Unknown bundle")
        oid = f"test_{uuid.uuid4().hex}"
        ex(T("topup_orders").insert({"user_id": user["id"], "bundle_id": b["id"], "razorpay_order_id": oid,
                                     "payment_id": oid, "amount_paise": int(b["inr"]) * 100, "orbs": int(b["orbs"]),
                                     "status": "paid", "paid_at": _iso(_now())}))
        after = credit(user["id"], paid=int(b["orbs"]))
        ledger(user["id"], "topup_test", 0, int(b["orbs"]), 0, oid, {"bundle": b["id"]})
        return {"ok": True, "wallet": wallet_shape(after)}

    # -------------------------------------------------------------- quest storage
    def progress_update(uid: str, qid: str, pkey: str, fn) -> int:
        """CAS upsert of one quest_progress row. fn(progress, meta) -> (new_progress, new_meta)."""
        for _ in range(10):
            r = ex(T("quest_progress").select("progress,meta").eq("user_id", uid).eq("quest_id", qid).eq("period_key", pkey).limit(1))
            if not r:
                newp, newm = fn(0, {})
                try:
                    ex(T("quest_progress").insert({"user_id": uid, "quest_id": qid, "period_key": pkey,
                                                   "progress": newp, "meta": newm}))
                    return newp
                except Exception:
                    continue                               # someone inserted first: re-read
            old, meta = int(r[0]["progress"]), r[0].get("meta") or {}
            newp, newm = fn(old, dict(meta))
            if newp == old and newm == meta:
                return old
            done = ex(T("quest_progress").update({"progress": newp, "meta": newm, "updated_at": _iso(_now())})
                      .eq("user_id", uid).eq("quest_id", qid).eq("period_key", pkey).eq("progress", old))
            if done:
                return newp
        return -1

    def touch_streak(uid: str) -> tuple[int, str]:
        """Marks today as active. Returns (streak_count, streak_start_day)."""
        today = _day_key()
        yesterday = _day_key(_local_now() - timedelta(days=1))
        for _ in range(4):
            r = ex(T("quest_progress").select("progress,meta,updated_at").eq("user_id", uid)
                   .eq("quest_id", "_streak").eq("period_key", "state").limit(1))
            if not r:
                try:
                    ex(T("quest_progress").insert({"user_id": uid, "quest_id": "_streak", "period_key": "state", "progress": 1,
                                                   "meta": {"last": today, "count": 1, "start": today}}))
                    return 1, today
                except Exception:
                    continue
            row = r[0]
            meta = row.get("meta") or {}
            count, start, last = int(meta.get("count", 0)), meta.get("start") or today, meta.get("last")
            if last == today:
                return count, start
            if last == yesterday and count > 0:
                count += 1
            else:
                count, start = 1, today
            done = ex(T("quest_progress").update({"progress": count, "meta": {"last": today, "count": count, "start": start},
                                                  "updated_at": _iso(_now())})
                      .eq("user_id", uid).eq("quest_id", "_streak").eq("period_key", "state")
                      .eq("updated_at", row["updated_at"]))
            if done:
                return count, start
        return 1, today

    def streak_view(count: int, start: str) -> tuple[int, str]:
        cycle = (count - 1) // 7 if count > 0 else 0
        return count - cycle * 7 if count > 0 else 0, f"{start}:{cycle}"

    def period_key(q: dict, streak: tuple[int, str]) -> str:
        if q["period"] == "daily":
            return _day_key()
        if q["period"] == "weekly":
            return _week_key()
        return streak_view(*streak)[1]

    def probe_count(tname: str, user_cols: tuple[str, ...], time_cols: tuple[str, ...], uid: str, since: datetime) -> Optional[int]:
        """Counts the user's rows since `since`. Column names differ between modules, so try the likely ones;
        None means no combination worked (the caller then falls back to reported events)."""
        for uc in user_cols:
            for tc in time_cols:
                try:
                    res = T(tname).select("id", count="exact").eq(uc, uid).gte(tc, _iso(since)).execute()
                    return int(res.count if res.count is not None else len(res.data or []))
                except Exception:
                    continue
        return None

    def refresh_probed(uid: str):
        day, since = _day_key(), _day_start_utc()
        for qid, tname, ucols, tcols in (
            ("d_post_note", "notes", ("user_id", "author_id"), ("updated_at", "created_at")),
            ("d_send_chats", "messages", ("sender_id", "user_id"), ("created_at",)),
        ):
            n = probe_count(tname, ucols, tcols, uid, since)
            if n is None:
                continue
            cap = QUEST_BY_ID[qid]["target"]
            progress_update(uid, qid, day, lambda old, meta, n=n, cap=cap: (max(old, min(n, cap)), meta))

    # -------------------------------------------------------------- quests
    def quest_list(uid: str, row: dict) -> dict:
        streak = touch_streak(uid)
        refresh_probed(uid)
        keys = list({_day_key(), _week_key(), streak_view(*streak)[1]})
        data = ex(T("quest_progress").select("quest_id,period_key,progress,claimed")
                  .eq("user_id", uid).in_("period_key", keys))
        have = {(r["quest_id"], r["period_key"]): r for r in data}
        mult = PREMIUM_MULTIPLIER if _premium_active(row) else 1.0
        out = []
        for q in QUESTS:
            pk = period_key(q, streak)
            r = have.get((q["id"], pk))
            progress = streak_view(*streak)[0] if q["period"] == "streak" else int(r["progress"]) if r else 0
            progress = min(progress, q["target"])
            claimed = bool(r and r["claimed"])
            out.append({"id": q["id"], "title": q["title"], "period": q["period"], "unit": q["unit"],
                        "target": q["target"], "progress": progress, "reward": q["reward"],
                        "reward_with_bonus": int(q["reward"] * mult + 0.5), "claimed": claimed,
                        "claimable": progress >= q["target"] and not claimed,
                        "tag": q.get("tag"), "promoter": q.get("promoter"), "ends": q.get("ends"),
                        "cta": q.get("cta"), "spotlight": bool(q.get("spotlight")), "cover": q.get("cover"),
                        "resets_at": _next_reset("weekly" if q["period"] == "weekly" else "daily") if q["period"] != "streak" else None})
        return {"quests": out, "streak": {"count": streak[0]}, "multiplier": mult, "wallet": wallet_shape(row)}

    @router.get("/quests")
    def quests(user: dict = Depends(cur)):
        return quest_list(user["id"], get_row(user["id"]))

    def session_beat(uid: str, kind: str, target: Optional[str], min_gap: float) -> tuple[bool, Optional[float]]:
        """Records a heartbeat. Returns (accepted, seconds_since_previous_or_None_for_first)."""
        now = _now()
        r = ex(T("watch_sessions").select("last_beat_at").eq("user_id", uid).eq("kind", kind).limit(1))
        if not r:
            try:
                ex(T("watch_sessions").insert({"user_id": uid, "kind": kind, "last_beat_at": _iso(now), "target_id": target}))
                return True, None
            except Exception:
                return False, None
        stamp = r[0]["last_beat_at"]
        last = _parse(stamp)
        gap = (now - last).total_seconds() if last else 1e9
        if gap < min_gap:
            return False, gap
        won = ex(T("watch_sessions").update({"last_beat_at": _iso(now), "target_id": target})
                 .eq("user_id", uid).eq("kind", kind).eq("last_beat_at", stamp))
        return (True, gap) if won else (False, gap)

    @router.post("/heartbeat")
    def heartbeat(body: BeatBody, user: dict = Depends(cur)):
        uid = user["id"]
        touch_streak(uid)
        day, week = _day_key(), _week_key()

        if body.kind == "reel":
            if not body.target_id:
                raise HTTPException(422, "target_id is required for reels")
            ok, _ = session_beat(uid, "reel", body.target_id, REEL_MIN_GAP)
            if not ok:
                return {"credited": 0, "reason": "too_fast"}
            q = QUEST_BY_ID["d_scroll_reels"]

            def fn(old, meta):
                seen = list(meta.get("seen", []))
                if body.target_id in seen or old >= q["target"]:
                    return old, meta
                seen.append(body.target_id)
                return old + 1, {"seen": seen[-60:]}

            p = progress_update(uid, q["id"], day, fn)
            return {"credited": 1, "progress": {q["id"]: {"progress": p, "target": q["target"]}}}

        if not body.visible or body.idle_s > MAX_IDLE_S:
            return {"credited": 0, "reason": "idle"}
        ok, gap = session_beat(uid, body.kind, body.target_id, BEAT_MIN_GAP)
        if not ok:
            return {"credited": 0, "reason": "too_soon", "next_beat_in": BEAT_SECONDS}
        if gap is None or gap > BEAT_MAX_GAP:
            return {"credited": 0, "reason": "started", "next_beat_in": BEAT_SECONDS}   # the clock restarts after a gap

        daily = QUEST_BY_ID["d_watch_video" if body.kind == "video" else "d_watch_live"]
        weekly = QUEST_BY_ID["w_watch_60"]
        pd = progress_update(uid, daily["id"], day, lambda old, meta: (min(old + BEAT_SECONDS, daily["target"]), meta))
        pw = progress_update(uid, weekly["id"], week, lambda old, meta: (min(old + BEAT_SECONDS, weekly["target"]), meta))
        return {"credited": BEAT_SECONDS, "next_beat_in": BEAT_SECONDS,
                "progress": {daily["id"]: {"progress": pd, "target": daily["target"]},
                             weekly["id"]: {"progress": pw, "target": weekly["target"]}}}

    @router.post("/quests/event")
    def quest_event(body: EventBody, user: dict = Depends(cur)):
        """Note / chat quests are counted from the notes and messages tables. This endpoint just asks for a recount.
        Only when those tables cannot be probed (unknown column names) does it fall back to counting the reported event."""
        uid = user["id"]
        qid, tname, ucols, tcols = (
            ("d_post_note", "notes", ("user_id", "author_id"), ("updated_at", "created_at")) if body.event == "note_posted"
            else ("d_send_chats", "messages", ("sender_id", "user_id"), ("created_at",))
        )
        n = probe_count(tname, ucols, tcols, uid, _day_start_utc())
        cap = QUEST_BY_ID[qid]["target"]
        if n is None:
            p = progress_update(uid, qid, _day_key(), lambda old, meta: (min(old + 1, cap), meta))
        else:
            p = progress_update(uid, qid, _day_key(), lambda old, meta: (max(old, min(n, cap)), meta))
        return {"quest_id": qid, "progress": p, "target": cap, "verified": n is not None}

    @router.post("/quests/spotlight-complete")
    def quest_spotlight_complete(body: SpotlightBody, user: dict = Depends(cur)):
        uid = user["id"]
        q = QUEST_BY_ID.get(body.quest_id)
        if not q or not q.get("spotlight"):
            raise HTTPException(404, "Unknown spotlight quest")
        cap = int(q["target"])
        p = progress_update(uid, q["id"], _day_key(), lambda old, meta: (max(old, min(body.watched_seconds, cap)), meta))
        return {"ok": True, "quest_id": q["id"], "progress": p, "target": cap, "claimable": p >= cap}

    @router.post("/claim")
    def claim(body: ClaimBody, user: dict = Depends(cur)):
        uid = user["id"]
        q = QUEST_BY_ID.get(body.quest_id)
        if not q:
            raise HTTPException(404, "Unknown quest")
        streak = touch_streak(uid)
        pk = period_key(q, streak)
        if q["period"] == "streak":
            if streak_view(*streak)[0] < q["target"]:
                raise HTTPException(409, "Quest is not complete yet")
            try:                                            # the row's primary key makes the claim atomic
                ex(T("quest_progress").insert({"user_id": uid, "quest_id": q["id"], "period_key": pk,
                                               "progress": q["target"], "claimed": True}))
            except Exception:
                raise HTTPException(409, "Already claimed")
        else:
            try:
                ex(T("quest_progress").insert({"user_id": uid, "quest_id": q["id"], "period_key": pk, "progress": 0}))
            except Exception:
                pass                                         # row already exists
            won = ex(T("quest_progress").update({"claimed": True, "updated_at": _iso(_now())})
                     .eq("user_id", uid).eq("quest_id", q["id"]).eq("period_key", pk)
                     .eq("claimed", False).gte("progress", q["target"]))
            if not won:
                cur_row = ex(T("quest_progress").select("claimed,progress").eq("user_id", uid)
                             .eq("quest_id", q["id"]).eq("period_key", pk).limit(1))
                if cur_row and cur_row[0]["claimed"]:
                    raise HTTPException(409, "Already claimed")
                raise HTTPException(409, "Quest is not complete yet")
        row = get_row(uid)
        mult = PREMIUM_MULTIPLIER if _premium_active(row) else 1.0
        reward = int(q["reward"] * mult + 0.5)
        try:
            after = credit(uid, earned=reward)
        except Exception:
            ex(T("quest_progress").update({"claimed": False}).eq("user_id", uid).eq("quest_id", q["id"]).eq("period_key", pk))
            raise
        ledger(uid, "quest", reward, 0, 0, f"{q['id']}@{pk}", {"base": q["reward"], "multiplier": mult})
        return {"ok": True, "quest_id": q["id"], "reward": reward, "multiplier": mult, "wallet": wallet_shape(after)}

    return router
