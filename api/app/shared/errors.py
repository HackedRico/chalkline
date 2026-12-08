from fastapi import status


class DomainError(Exception):
    status_code = status.HTTP_422_UNPROCESSABLE_CONTENT

    def body(self) -> dict[str, object]:
        return {"detail": str(self)}
