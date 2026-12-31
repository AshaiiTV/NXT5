-- One immutable schedule and at most one PNG per batch, shared by its receipts.
-- Previous batches are immediate text-only announcements.
alter table discord_community_batches
  add column scheduled_at timestamptz,
  add column schedule_config_version bigint,
  add column cancelled_at timestamptz,
  add column image_base64 text,
  add column image_hash text,
  add column image_alt text,
  add constraint community_schedule_valid check (
    (scheduled_at is null) = (schedule_config_version is null)
    and (cancelled_at is null or (scheduled_at is not null and cancelled_at < scheduled_at))
  ),
  add constraint community_image_valid check (
    (image_base64 is null and image_hash is null and image_alt is null)
    or (image_base64 is not null and octet_length(image_base64) between 1 and 4194304
        and image_hash is not null and image_hash ~ '^[a-f0-9]{64}$'
        and image_alt is not null and char_length(image_alt) <= 512)
  );

create index discord_community_schedule_due on discord_community_batches(scheduled_at)
  where scheduled_at is not null and cancelled_at is null;
create index discord_community_queue on discord_community_announcements(reference) where status='queued';

create or replace function nxt5_community_batch_identity() returns trigger language plpgsql as $$
begin
  if row(old.reference,old.application_id,old.bot_id,old.content,old.content_hash,old.destinations,
         old.scheduled_at,old.schedule_config_version,old.image_base64,old.image_hash,old.image_alt)
    is distinct from row(new.reference,new.application_id,new.bot_id,new.content,new.content_hash,new.destinations,
         new.scheduled_at,new.schedule_config_version,new.image_base64,new.image_hash,new.image_alt)
    or (old.cancelled_at is not null and old.cancelled_at is distinct from new.cancelled_at) then
    raise exception 'An announcement reference is immutable';
  end if;
  return new;
end $$;
