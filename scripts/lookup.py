import argparse
import functools
import logging
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.buildings import service, sources
from app.shared.db import Base
from app.shared.recorded_http import RecordingTransport

FIXTURES = Path(__file__).resolve().parent.parent / "api/app/buildings/fixtures"


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Print the Building for an address, looked up on the live network."
    )
    parser.add_argument("address")
    parser.add_argument(
        "--picked",
        nargs=2,
        type=float,
        metavar=("LON", "LAT"),
        help="build from this point, as when the contractor picks the building",
    )
    parser.add_argument(
        "--record",
        action="store_true",
        help=f"save every response under {FIXTURES} for the tests to replay",
    )
    args = parser.parse_args()
    logging.basicConfig(
        level=logging.INFO, format="%(levelname)s %(name)s: %(message)s"
    )
    if args.record:
        sources.open_client = functools.partial(
            sources.open_client, RecordingTransport(FIXTURES)
        )
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        try:
            building = service.find_or_create(session, args.address, args.picked)
        except service.AddressNotFound as error:
            raise SystemExit(f"{error} Near: {error.near}") from error
        print(service.BuildingRead.model_validate(building).model_dump_json(indent=2))


if __name__ == "__main__":
    main()
