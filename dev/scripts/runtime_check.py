"""Run the compiled component with real host permissions and isolated SQLite storage."""

import asyncio
import base64
import json
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

ROOT = Path(__file__).resolve().parents[5]
EXT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
TEMP = TemporaryDirectory(prefix="lnbits-dashboard-runtime-")
os.environ["DEBUG"] = "false"
os.environ["LNBITS_DATA_FOLDER"] = TEMP.name
os.environ["LNBITS_DATABASE_URL"] = ""
os.environ["LNBITS_BACKEND_WALLET_CLASS"] = "FakeWallet"
os.environ["LNBITS_WASM_EXTENSIONS_PATH"] = str(EXT.parent)

from fastapi import HTTPException, Request
from lnbits.core.services.extensions import wasm_runtime_limit_defaults
from lnbits.core.wasm_ext.api.host import ExtensionHostAPI
from lnbits.core.wasm_ext.routes.manifest import _manifest_endpoint
from lnbits.core.wasm_ext.routes.response import wasm_api_response
from lnbits.core.wasm_ext.storage.crud import _run_storage_migration
from lnbits.core.wasm_ext.wasm.invoke import _invoke_wasm_extension_export_sync
from lnbits.core.wasm_ext.wasm.loader import load_wasm_extension
from lnbits.db import Database
from lnbits.helpers import sha256s
from lnbits.settings import settings


async def main():
    settings.lnbits_data_folder = TEMP.name
    settings.lnbits_database_url = None
    settings.lnbits_wasm_extensions_path = str(EXT.parent)
    extension = load_wasm_extension(EXT.name)
    async with Database(f"ext_{extension.id}").connect() as conn:
        await _run_storage_migration(conn, EXT / "storage/migrations/0001_initial.json")
    limits = wasm_runtime_limit_defaults()
    loop = asyncio.get_running_loop()

    async def call(name, data=None, owner="alice", public=False, permissions=None):
        api = ExtensionHostAPI(
            extension.id,
            extension.config.permissions if permissions is None else permissions,
            user_id=None if public else owner,
            context="public" if public else "user",
            owner_id=None if public else sha256s(owner),
        )
        return await asyncio.to_thread(
            _invoke_wasm_extension_export_sync,
            extension,
            name,
            data or {},
            api,
            loop,
            "dashboard-check",
            limits,
        )

    def value(response):
        assert response.get("ok") is True, response
        return response["data"]

    async def denied(name, data=None, **kwargs):
        try:
            response = await call(name, data, **kwargs)
            assert response.get("ok") is False, response
        except PermissionError:
            pass

    source = value(await call("create-dashboard", {"name": "My links"}))
    other = value(await call("create-dashboard", {"name": "Bob links"}, owner="bob"))
    item = value(
        await call(
            "create-item",
            {
                "owner_data_id": source["id"],
                "name": "Wallet",
                "link": "/wallet",
                "icon": "bolt",
            },
        )
    )
    value(
        await call(
            "create-item",
            {
                "owner_data_id": other["id"],
                "name": "Bob wallet",
                "link": "https://example.com",
            },
            owner="bob",
        )
    )
    assert value(await call("list-dashboards"))["total"] == 1
    assert value(await call("list-items"))["total"] == 1
    for name in ["get-dashboard", "update-dashboard", "delete-dashboard"]:
        await denied(name, source, owner="bob")
    for name in ["get-item", "update-item", "delete-item"]:
        await denied(name, item, owner="bob")
    await denied("update-item", {**item, "owner_data_id": other["id"]})
    await denied("create-item", {**item, "owner_data_id": other["id"]})
    await denied("list-items", {"owner_data_id": other["id"]})
    public = value(await call("get-public", source, public=True))
    await check_sharing(extension, source["id"], call, limits)
    assert public["total"] == 1
    assert set(public) == {"id", "name", "items", "total"}
    assert set(public["items"][0]) == {"id", "name", "link", "icon"}
    assert public["items"][0]["id"] == item["id"]
    await denied("list-dashboards", public=True)
    await denied("create-dashboard", {"name": "Anonymous write"}, public=True)
    await denied("delete-item", item, public=True)
    await denied("list-dashboards", permissions=[])
    await denied("get-public", source, public=True, permissions=[])
    await denied("dashboard-manifest", source, public=True, permissions=[])
    await denied("create-item", {**item, "link": "javascript:alert(1)"})
    await denied("create-item", {**item, "icon": "img:https://example.com/a.png"})
    await denied("list-items", {"limit": 101})
    value(await call("update-dashboard", {**source, "name": "Updated links"}))
    value(await call("update-item", {**item, "name": "Updated wallet"}))
    assert (
        value(await call("list-items", {"search": "Updated", "limit": "1"}))["total"]
        == 1
    )
    assert (
        value(
            await call(
                "get-public", {**source, "limit": "1", "offset": "1"}, public=True
            )
        )["items"]
        == []
    )
    value(await call("delete-dashboard", source))
    await denied("get-public", source, public=True)
    await denied("dashboard-manifest", source, public=True)
    assert (await call("download-qr", source, public=True))["status"] == 400
    assert value(await call("list-dashboards"))["total"] == 0
    # Retained items can be moved to a new dashboard without resurrecting the old page.
    replacement = value(await call("create-dashboard", {"name": "Replacement"}))
    value(await call("update-item", {**item, "owner_data_id": replacement["id"]}))
    assert value(await call("get-public", replacement, public=True))["total"] == 1
    value(await call("delete-item", item))
    assert value(await call("get-public", replacement, public=True))["total"] == 0
    print(
        "dashboardwasm: compiled WIT, SQLite migration, CRUD, two-owner isolation, "
        "manifest, PNG download, anonymous projection, permission denials and "
        "deletion/reassignment OK"
    )


async def check_sharing(extension, dashboard_id, call, limits):
    async def manifest_source(request):
        return await call("dashboard-manifest", {"id": dashboard_id}, public=True)

    path = f"/ext-manifest/dashboardwasm/{dashboard_id}"
    request = Request({"type": "http", "path": path, "query_string": b""})
    response = await _manifest_endpoint(extension.id, manifest_source)(request)
    assert response.media_type == "application/manifest+json"
    manifest = json.loads(response.body)
    assert manifest["name"] == "Dashboard My links"
    assert manifest["id"] == f"/ext/dashboardwasm/{dashboard_id}"
    launch = manifest["id"] + "/"
    assert manifest["scope"] == manifest["start_url"] == launch
    assert manifest["shortcuts"][0]["url"] == launch
    assert all(icon["type"] == "image/png" for icon in manifest["icons"])

    # Use a packaged 512px image to exercise the real host image validator.
    png = (EXT / "static/maskable_icon_x512.png").read_bytes()
    payload = {"id": dashboard_id, "qr": {"png": base64.b64encode(png).decode()}}
    download = await call("download-qr", payload, public=True)
    route = next(r for r in extension.config.api_routes if r.export == "download-qr")
    installed = SimpleNamespace(active=True, permissions=extension.config.permissions)
    with patch(
        "lnbits.core.wasm_ext.routes.download.get_installed_extension",
        AsyncMock(return_value=installed),
    ):
        response = await wasm_api_response(extension.id, route, download, limits)
        assert response.body == png
        assert response.headers["content-type"] == "image/png"
        assert (
            response.headers["content-disposition"]
            == 'attachment; filename="dashboard-qr.png"'
        )
        installed.permissions = []
        try:
            await wasm_api_response(extension.id, route, download, limits)
        except HTTPException as error:
            assert error.status_code == 403
        else:
            raise AssertionError("Download succeeded after permission revocation.")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    finally:
        TEMP.cleanup()
