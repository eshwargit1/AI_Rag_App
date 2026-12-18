"""Authentication API routes for user registration and login."""

from fastapi import APIRouter, HTTPException

try:
    from .. import auth
    from ..schemas import LoginRequest, RegisterRequest
except ImportError:
    import auth
    from schemas import LoginRequest, RegisterRequest

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register")
def register(request: RegisterRequest) -> dict[str, object]:
    """Create a new user account in Supabase with password strength verification."""
    try:
        return auth.register_user(request.name, request.email, request.password)
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err)) from err
    except FileExistsError as err:
        raise HTTPException(status_code=409, detail=str(err)) from err


@router.post("/login")
def login(request: LoginRequest) -> dict[str, object]:
    """Strictly validate user credentials against Supabase and return signed token."""
    try:
        return auth.login_user(request.email, request.password)
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err)) from err
    except PermissionError as err:
        raise HTTPException(status_code=401, detail=str(err)) from err

