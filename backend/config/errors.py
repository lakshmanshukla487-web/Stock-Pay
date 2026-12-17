"""One error shape for the whole API: {"code", "message", "fields"?, "params"?}.

The website translates `code`; `message` is the English fallback."""
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler


class Problem(exceptions.APIException):
    """A business rule said no."""
    status_code = status.HTTP_409_CONFLICT

    def __init__(self, code, message, http=None, **params):
        self.problem_code, self.message, self.params = code, message, params
        if http:
            self.status_code = http
        super().__init__(detail=message, code=code)


def _first(value):
    while isinstance(value, (list, tuple)) and value:
        value = value[0]
    if isinstance(value, dict):
        return _first(next(iter(value.values())))
    return value


def handler(exc, context):
    if isinstance(exc, Problem):
        return Response({"code": exc.problem_code, "message": exc.message, "params": exc.params}, status=exc.status_code)
    response = exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, exceptions.ValidationError):
        detail = response.data
        fields = {}
        if isinstance(detail, dict):
            for key, value in detail.items():
                err = _first(value)
                fields[key] = {"code": getattr(err, "code", "invalid"), "message": str(err)}
        message = next(iter(fields.values()))["message"] if fields else str(_first(detail))
        response.data = {"code": "invalid", "message": message, "fields": fields}
    elif isinstance(exc, exceptions.Throttled):
        response.data = {"code": "too_many", "message": "Too many attempts. Wait a minute and try again."}
    else:
        code = getattr(exc, "default_code", "error")
        response.data = {"code": code, "message": str(getattr(exc, "detail", "Something went wrong."))}
    return response
