-- Gritos grabados en el teléfono. Alejandro lo corre en el SQL editor.
-- No toca cindy_board ni los días ya cargados. No usa ninguna clave secreta.
-- El sitio sube con la clave publishable (rol anon). Cualquiera que la lea del JS
-- puede subir o pisar archivos de este bucket. El límite es 5 MB y solo audio.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'shouts',
  'shouts',
  true,
  5242880,
  array[
    'audio/webm',
    'audio/mp4',
    'video/mp4',
    'audio/mpeg',
    'audio/mp3',
    'audio/aac',
    'audio/x-m4a',
    'audio/wav',
    'audio/ogg'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "shouts public read" on storage.objects;
drop policy if exists "shouts anon insert" on storage.objects;
drop policy if exists "shouts anon update" on storage.objects;

create policy "shouts public read"
on storage.objects
for select
to public
using (bucket_id = 'shouts');

create policy "shouts anon insert"
on storage.objects
for insert
to anon
with check (bucket_id = 'shouts');

create policy "shouts anon update"
on storage.objects
for update
to anon
using (bucket_id = 'shouts')
with check (bucket_id = 'shouts');
