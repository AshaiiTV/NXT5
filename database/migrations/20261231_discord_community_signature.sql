-- Existing and future batches keep their current footer unless explicitly changed.
alter table discord_community_batches
  add column hide_reference boolean not null default false,
  add constraint community_signature_requires_scheduled_image
    check (not hide_reference or (scheduled_at is not null and image_hash is not null));
