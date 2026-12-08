import pytest
from sqlalchemy.orm import Session

from app.projects import service
from app.projects.models import Layout, LinePhoto, Project
from app.projects.schemas import (
    Anchor,
    LineCreate,
    LineUpdate,
    PlacedFixture,
    RoomCreate,
    RoomLayout,
)
from conftest import pixel_size, solid_jpeg

HOUSE = "7403 Dartmouth Ave, College Park, MD"
ANCHOR = Anchor(position=(1.0, 2.0, 3.0), normal=(0.0, 0.0, 1.0))
LIVING_ROOM = RoomCreate(name="Living room", width_m=5.2, depth_m=4.1, height_m=2.6)
TUB_ON_THE_WEST_WALL = RoomLayout(
    openings=[],
    fixtures=[PlacedFixture(name="tub", side="west", span=(0.0, 1.5))],
)
ROT = solid_jpeg(1600, 1200, "sienna")
STAIN = solid_jpeg(900, 1600, "khaki")


@pytest.fixture
def project(session: Session) -> Project:
    project, _ = service.create_project(session, HOUSE, "Trim repair", "Harlan", "Sam")
    return project


def agreed(session: Session, project: Project) -> Project:
    return service.agree(session, project.id, None, project.revision)


def line_titles(project: Project) -> list[tuple[int, str]]:
    return [(line.position, line.title) for line in project.lines]


def test_projects_at_one_address_share_the_building(
    session: Session, project: Project
) -> None:
    other, _ = service.create_project(session, HOUSE, "Gutters", "", "")

    assert other.building.id == project.building.id


def test_total_sums_prices_of_included_lines_only(
    session: Session, project: Project
) -> None:
    service.add_line(session, project.id, LineCreate(title="Trim", price_cents=45000))
    service.add_line(session, project.id, LineCreate(title="Paint", status="excluded"))
    service.add_line(session, project.id, LineCreate(title="Unpriced"))
    service.add_line(session, project.id, LineCreate(title="Gutter", price_cents=500))

    assert project.included_total_cents == 45500


def test_positions_follow_creation_order_and_close_gaps(
    session: Session, project: Project
) -> None:
    for title in ("first", "second", "third"):
        service.add_line(session, project.id, LineCreate(title=title))

    service.delete_line(session, project.id, project.lines[1].id)

    assert line_titles(project) == [(1, "first"), (2, "third")]
    service.add_line(session, project.id, LineCreate(title="fourth"))
    assert line_titles(project)[-1] == (3, "fourth")


def test_lines_added_at_once_each_get_their_own_position(
    session: Session, project: Project
) -> None:
    other_request = Session(session.get_bind(), expire_on_commit=False)
    read_before_the_first_line = service.get_project(other_request, project.id)
    assert read_before_the_first_line.lines == []

    service.add_line(session, project.id, LineCreate(title="first"))
    service.add_line(other_request, project.id, LineCreate(title="second"))
    session.expire_all()

    stored = service.get_project(session, project.id)
    assert line_titles(stored) == [(1, "first"), (2, "second")]


def test_every_scope_change_clears_the_agreement(
    session: Session, project: Project
) -> None:
    service.add_line(session, project.id, LineCreate(title="Trim"))
    line_id = project.lines[0].id
    changes = [
        lambda: service.add_room(session, project.id, LIVING_ROOM),
        lambda: service.set_room_layout(
            session, project.id, project.rooms[0].id, TUB_ON_THE_WEST_WALL
        ),
        lambda: service.clear_room_layout(session, project.id, project.rooms[0].id),
        lambda: service.delete_room(session, project.id, project.rooms[0].id),
        lambda: service.add_line(session, project.id, LineCreate(title="Paint")),
        lambda: service.update_line(
            session, project.id, line_id, LineUpdate(reason="Rot")
        ),
        lambda: service.add_photo(session, project.id, line_id, ROT),
        lambda: service.delete_photo(
            session, project.id, line_id, project.lines[0].photos[0].id
        ),
        lambda: service.delete_line(session, project.id, project.lines[-1].id),
    ]

    for change in changes:
        assert agreed(session, project).agreed_at is not None
        assert change().agreed_at is None


def test_every_scope_change_makes_a_new_revision(
    session: Session, project: Project
) -> None:
    seen = [project.revision]
    seen.append(service.add_room(session, project.id, LIVING_ROOM).revision)
    seen.append(
        service.add_line(session, project.id, LineCreate(title="Trim")).revision
    )
    line_id = project.lines[0].id
    seen.append(
        service.update_line(
            session, project.id, line_id, LineUpdate(reason="Rot")
        ).revision
    )
    seen.append(service.add_photo(session, project.id, line_id, ROT).revision)
    photo_id = project.lines[0].photos[0].id
    seen.append(service.delete_photo(session, project.id, line_id, photo_id).revision)
    seen.append(service.delete_line(session, project.id, line_id).revision)
    seen.append(service.delete_room(session, project.id, project.rooms[0].id).revision)

    assert seen == sorted(set(seen))


def test_a_question_keeps_the_agreement_and_the_revision(
    session: Session, project: Project
) -> None:
    service.add_line(session, project.id, LineCreate(title="Trim"))
    revision = agreed(session, project).revision

    asked = service.ask(
        session,
        project.id,
        project.lines[0].id,
        None,
        "Is paint included?",
    )

    assert asked.agreed_at is not None
    assert asked.revision == revision
    assert asked.lines[0].questions[0].text == "Is paint included?"


def photographed_line(session: Session, project: Project, *jpegs: bytes) -> str:
    service.add_line(session, project.id, LineCreate(title="Corner board"))
    line_id = project.lines[-1].id
    for jpeg in jpegs:
        service.add_photo(session, project.id, line_id, jpeg)
    return line_id


def stored_photos(
    session: Session, project: Project, line_id: str
) -> list[tuple[int, int]]:
    line = next(line for line in project.lines if line.id == line_id)
    return [
        pixel_size(service.photo_jpeg(session, project.id, line_id, photo.id))
        for photo in line.photos
    ]


def test_a_line_keeps_its_photos_in_the_order_they_were_added(
    session: Session, project: Project
) -> None:
    line_id = photographed_line(session, project, ROT, STAIN)

    assert stored_photos(session, project, line_id) == [
        pixel_size(ROT),
        pixel_size(STAIN),
    ]


def test_removing_a_photo_leaves_the_others(session: Session, project: Project) -> None:
    line_id = photographed_line(session, project, ROT, STAIN)
    rot_id = project.lines[0].photos[0].id

    service.delete_photo(session, project.id, line_id, rot_id)

    assert stored_photos(session, project, line_id) == [pixel_size(STAIN)]
    with pytest.raises(service.NotFound, match=rot_id):
        service.photo_jpeg(session, project.id, line_id, rot_id)


def test_a_full_line_refuses_one_more_photo(session: Session, project: Project) -> None:
    line_id = photographed_line(session, project, *[ROT] * service.MAX_PHOTOS_PER_LINE)
    revision = project.revision

    with pytest.raises(service.InvalidScope, match="Remove one"):
        service.add_photo(session, project.id, line_id, STAIN)

    assert len(project.lines[0].photos) == service.MAX_PHOTOS_PER_LINE
    assert project.revision == revision


def test_a_line_holds_twenty_photos(session: Session, project: Project) -> None:
    line_id = photographed_line(session, project, *[ROT] * 20)

    assert len(project.lines[0].photos) == 20
    with pytest.raises(service.InvalidScope, match="at most 20 photos"):
        service.add_photo(session, project.id, line_id, STAIN)


def thumbnail(session: Session, project: Project, line_id: str, index: int) -> bytes:
    photo_id = project.lines[0].photos[index].id
    return service.photo_thumbnail(session, project.id, line_id, photo_id)


def test_a_photo_gets_a_thumbnail_320_pixels_on_its_long_side(
    session: Session, project: Project
) -> None:
    line_id = photographed_line(session, project, ROT, STAIN)

    assert pixel_size(thumbnail(session, project, line_id, 0)) == (320, 240)
    assert pixel_size(thumbnail(session, project, line_id, 1)) == (180, 320)


def test_a_thumbnail_is_kept_when_the_photo_is_added(
    session: Session, project: Project
) -> None:
    line_id = photographed_line(session, project, ROT)

    stored = project.lines[0].photos[0].thumbnail

    assert stored is not None
    assert stored.jpeg == thumbnail(session, project, line_id, 0)


def test_a_photo_smaller_than_a_thumbnail_is_not_enlarged(
    session: Session, project: Project
) -> None:
    line_id = photographed_line(session, project, solid_jpeg(200, 100, "gray"))

    assert pixel_size(thumbnail(session, project, line_id, 0)) == (200, 100)


def test_a_photo_kept_before_thumbnails_gets_one_on_first_request(
    session: Session, project: Project
) -> None:
    line_id = photographed_line(session, project)
    project.lines[0].photos.append(LinePhoto(jpeg=ROT))
    session.commit()

    first = thumbnail(session, project, line_id, 0)

    assert pixel_size(first) == (320, 240)
    stored = project.lines[0].photos[0].thumbnail
    assert stored is not None
    assert stored.jpeg == first
    assert thumbnail(session, project, line_id, 0) == first


def test_a_body_that_starts_like_a_jpeg_but_is_no_photo_is_refused(
    session: Session, project: Project
) -> None:
    line_id = photographed_line(session, project)
    revision = project.revision

    with pytest.raises(service.UnreadablePhoto, match="not a JPEG"):
        service.add_photo(session, project.id, line_id, b"\xff\xd8\xff not a photo")

    assert project.lines[0].photos == []
    assert project.revision == revision


def test_removing_a_photo_removes_its_thumbnail(
    session: Session, project: Project
) -> None:
    line_id = photographed_line(session, project, ROT)
    photo_id = project.lines[0].photos[0].id

    service.delete_photo(session, project.id, line_id, photo_id)

    with pytest.raises(service.NotFound, match=photo_id):
        service.photo_thumbnail(session, project.id, line_id, photo_id)


def test_deleting_a_line_deletes_its_photos(session: Session, project: Project) -> None:
    line_id = photographed_line(session, project, ROT)
    photo_id = project.lines[0].photos[0].id

    service.delete_line(session, project.id, line_id)

    with pytest.raises(service.NotFound):
        service.photo_jpeg(session, project.id, line_id, photo_id)


def test_deleting_a_room_keeps_the_photos_of_its_lines(
    session: Session, project: Project
) -> None:
    room_id = service.add_room(session, project.id, LIVING_ROOM).rooms[0].id
    service.add_line(session, project.id, LineCreate(title="Ceiling", space=room_id))
    line_id = project.lines[0].id
    service.add_photo(session, project.id, line_id, STAIN)

    service.delete_room(session, project.id, room_id)

    assert stored_photos(session, project, line_id) == [pixel_size(STAIN)]


def test_a_photo_is_not_served_through_another_project(
    session: Session, project: Project
) -> None:
    line_id = photographed_line(session, project, ROT)
    photo_id = project.lines[0].photos[0].id
    other, _ = service.create_project(session, HOUSE, "Gutters", "", "")

    with pytest.raises(service.NotFound):
        service.photo_jpeg(session, other.id, line_id, photo_id)
    with pytest.raises(service.NotFound):
        service.photo_thumbnail(session, other.id, line_id, photo_id)


def test_a_photo_on_a_missing_line_or_a_missing_photo_is_not_found(
    session: Session, project: Project
) -> None:
    line_id = photographed_line(session, project)

    with pytest.raises(service.NotFound, match="l_nope00"):
        service.add_photo(session, project.id, "l_nope00", ROT)
    with pytest.raises(service.NotFound, match="ph_nope00"):
        service.delete_photo(session, project.id, line_id, "ph_nope00")


def test_a_room_keeps_its_kind_and_is_other_when_none_is_given(
    session: Session, project: Project
) -> None:
    kitchen = RoomCreate(
        name="Kitchen", kind="kitchen", width_m=3.7, depth_m=3.7, height_m=2.4
    )

    service.add_room(session, project.id, LIVING_ROOM)
    service.add_room(session, project.id, kitchen)

    assert [room.kind for room in project.rooms] == ["other", "kitchen"]


def test_agreeing_keeps_the_revision(session: Session, project: Project) -> None:
    service.add_line(session, project.id, LineCreate(title="Trim"))
    revision = project.revision

    assert agreed(session, project).revision == revision


def test_agreeing_to_a_scope_that_changed_since_is_refused(
    session: Session, project: Project
) -> None:
    service.add_line(session, project.id, LineCreate(title="Trim", price_cents=155000))
    revision_the_customer_read = project.revision
    service.add_line(session, project.id, LineCreate(title="Roof", price_cents=500000))

    with pytest.raises(service.ScopeChanged, match="Read it again, then agree"):
        service.agree(session, project.id, None, revision_the_customer_read)

    assert service.get_project(session, project.id).agreed_at is None


def test_a_room_placed_in_the_house_keeps_its_floor_and_spot(
    session: Session, project: Project
) -> None:
    placed = LIVING_ROOM.model_copy(update={"level": 1, "center": (0.5, -1.25)})

    service.add_room(session, project.id, LIVING_ROOM)
    service.add_room(session, project.id, placed)

    assert [(room.level, room.center) for room in project.rooms] == [
        (None, None),
        (1, [0.5, -1.25]),
    ]


def test_a_room_in_a_notch_of_the_outline_is_refused(
    session: Session, project: Project
) -> None:
    in_the_notch = LIVING_ROOM.model_copy(update={"level": 0, "center": (-5.2, 1.5)})

    with pytest.raises(service.RoomOutOfPlace, match="outside the building"):
        service.add_room(session, project.id, in_the_notch)

    assert project.rooms == []


def test_deleting_a_room_moves_its_lines_outside_unpinned(
    session: Session, project: Project
) -> None:
    room_id = service.add_room(session, project.id, LIVING_ROOM).rooms[0].id
    service.add_line(
        session, project.id, LineCreate(title="Ceiling", space=room_id, anchor=ANCHOR)
    )
    service.add_line(session, project.id, LineCreate(title="Trim", anchor=ANCHOR))

    service.delete_room(session, project.id, room_id)

    ceiling, trim = project.lines
    assert (ceiling.space, ceiling.anchor, ceiling.place) == ("exterior", None, None)
    assert trim.anchor == {"position": [1.0, 2.0, 3.0], "normal": [0.0, 0.0, 1.0]}
    assert project.rooms == []


def test_excluding_a_priced_line_clears_its_price(
    session: Session, project: Project
) -> None:
    service.add_line(session, project.id, LineCreate(title="Trim", price_cents=900))

    service.update_line(
        session, project.id, project.lines[0].id, LineUpdate(status="done")
    )

    assert project.lines[0].price_cents is None
    assert project.included_total_cents == 0


def test_price_on_an_excluded_line_is_refused(
    session: Session, project: Project
) -> None:
    service.add_line(session, project.id, LineCreate(title="Paint", status="excluded"))

    with pytest.raises(service.InvalidScope, match="price_cents"):
        service.update_line(
            session, project.id, project.lines[0].id, LineUpdate(price_cents=100)
        )


def test_moving_a_line_to_another_space_unpins_it(
    session: Session, project: Project
) -> None:
    room_id = service.add_room(session, project.id, LIVING_ROOM).rooms[0].id
    service.add_line(session, project.id, LineCreate(title="Trim", anchor=ANCHOR))

    service.update_line(
        session, project.id, project.lines[0].id, LineUpdate(space=room_id)
    )

    assert (project.lines[0].space, project.lines[0].anchor) == (room_id, None)


def test_clicking_a_spot_for_a_placed_line_replaces_the_place(
    session: Session, project: Project
) -> None:
    service.add_line(session, project.id, LineCreate(title="Trim", place="roof"))

    service.update_line(
        session, project.id, project.lines[0].id, LineUpdate(anchor=ANCHOR)
    )

    assert project.lines[0].place is None
    assert project.lines[0].anchor == ANCHOR.model_dump(mode="json")


def test_a_change_that_gives_a_spot_and_a_place_keeps_both(
    session: Session, project: Project
) -> None:
    service.add_line(session, project.id, LineCreate(title="Trim"))

    service.update_line(
        session,
        project.id,
        project.lines[0].id,
        LineUpdate(anchor=ANCHOR, place="front_door"),
    )

    assert project.lines[0].place == "front_door"
    assert project.lines[0].anchor == ANCHOR.model_dump(mode="json")


def test_a_change_to_the_wording_keeps_the_place(
    session: Session, project: Project
) -> None:
    service.add_line(session, project.id, LineCreate(title="Trim", place="roof"))

    service.update_line(
        session, project.id, project.lines[0].id, LineUpdate(reason="Rot")
    )

    assert project.lines[0].place == "roof"


def test_moving_a_placed_line_into_a_room_drops_the_place(
    session: Session, project: Project
) -> None:
    room_id = service.add_room(session, project.id, LIVING_ROOM).rooms[0].id
    service.add_line(session, project.id, LineCreate(title="Trim", place="left_wall"))

    service.update_line(
        session, project.id, project.lines[0].id, LineUpdate(space=room_id)
    )

    assert (project.lines[0].space, project.lines[0].place) == (room_id, None)


def test_a_place_on_a_line_in_a_room_is_refused(
    session: Session, project: Project
) -> None:
    room_id = service.add_room(session, project.id, LIVING_ROOM).rooms[0].id
    service.add_line(session, project.id, LineCreate(title="Ceiling", space=room_id))
    service.add_line(session, project.id, LineCreate(title="Trim"))
    ceiling, trim = project.lines

    with pytest.raises(service.InvalidScope):
        service.update_line(session, project.id, ceiling.id, LineUpdate(place="roof"))
    with pytest.raises(service.InvalidScope):
        service.update_line(
            session, project.id, trim.id, LineUpdate(space=room_id, place="roof")
        )

    assert (ceiling.place, trim.space, trim.place) == (None, "exterior", None)


def test_line_in_a_room_of_another_project_is_refused(
    session: Session, project: Project
) -> None:
    other, _ = service.create_project(session, HOUSE, "Gutters", "", "")
    foreign_room = service.add_room(session, other.id, LIVING_ROOM).rooms[0].id

    with pytest.raises(service.InvalidScope, match="not a room of this project"):
        service.add_line(
            session, project.id, LineCreate(title="Trim", space=foreign_room)
        )


def test_missing_project_raises_not_found(session: Session) -> None:
    with pytest.raises(service.NotFound, match="p_nope00"):
        service.get_project(session, "p_nope00")


def test_only_the_key_a_project_was_created_with_can_edit_it(
    session: Session,
) -> None:
    project, edit_key = service.create_project(session, HOUSE, "Trim repair", "", "")
    _, other_key = service.create_project(session, HOUSE, "Gutters", "", "")

    assert edit_key.startswith("k_")
    assert service.can_edit(project, edit_key)
    assert not service.can_edit(project, other_key)
    assert not service.can_edit(project, None)
    with pytest.raises(service.EditNotAllowed, match="contractor's link"):
        service.require_edit_key(session, project.id, None)


def test_saving_the_same_layout_again_keeps_the_agreement_and_the_revision(
    session: Session, project: Project
) -> None:
    room_id = service.add_room(session, project.id, LIVING_ROOM).rooms[0].id
    service.set_room_layout(session, project.id, room_id, TUB_ON_THE_WEST_WALL)
    revision = agreed(session, project).revision

    again = service.set_room_layout(
        session, project.id, room_id, TUB_ON_THE_WEST_WALL.model_copy(deep=True)
    )

    assert again.agreed_at is not None
    assert again.revision == revision


def test_clearing_a_layout_that_is_not_there_keeps_the_agreement(
    session: Session, project: Project
) -> None:
    room_id = service.add_room(session, project.id, LIVING_ROOM).rooms[0].id
    revision = agreed(session, project).revision

    cleared = service.clear_room_layout(session, project.id, room_id)

    assert cleared.agreed_at is not None
    assert cleared.revision == revision


def test_deleting_a_room_deletes_its_layout(session: Session, project: Project) -> None:
    room_id = service.add_room(session, project.id, LIVING_ROOM).rooms[0].id
    service.set_room_layout(session, project.id, room_id, TUB_ON_THE_WEST_WALL)

    service.delete_room(session, project.id, room_id)

    assert session.query(Layout).count() == 0
