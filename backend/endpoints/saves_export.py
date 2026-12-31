"""rommking: download your saves as one zip, with readable names.

The zip holds the newest save of each of your games as
`<platform folder>/<rom file name>.<save extension>`, the layout of the
"Readable save export" folder, so it can be copied straight into an emulator.
"""

from datetime import UTC, datetime

from fastapi import Request, status
from fastapi.responses import StreamingResponse

from decorators.auth import protected_route
from handler.assets.export import ExportFile, stream_save_data
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter
from tasks.scheduled.export_saves import safe_name, user_save_files
from utils.nginx import content_disposition
from utils.router import APIRouter

router = APIRouter(prefix="/rommking", tags=["rommking"])


@protected_route(
    router.get,
    "/saves/export",
    [Scope.ASSETS_READ],
    response_class=StreamingResponse,
    responses={
        status.HTTP_200_OK: {
            "description": "A zip of your newest saves, with a `manifest.json`.",
            "content": {
                "application/zip": {"schema": {"type": "string", "format": "binary"}}
            },
        }
    },
)
def download_my_saves(request: Request) -> StreamingResponse:
    """Your newest save of every game as one zip, named the way emulators look for them."""
    user = request.user
    visibility = get_rom_visibility_filter(request)
    files = [
        ExportFile(source=source, archive_path=name, entry={"path": name})
        for name, source in sorted(
            user_save_files(user.id, visibility.clauses()).items()
        )
    ]
    file_name = (
        f"romking-saves-{safe_name(user.username)}-{datetime.now(UTC):%Y-%m-%d}.zip"
    )
    return StreamingResponse(
        stream_save_data(files),
        media_type="application/zip",
        headers={
            "Content-Disposition": content_disposition(file_name),
            "Cache-Control": "no-store",
        },
    )
