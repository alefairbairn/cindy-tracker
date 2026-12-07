# Cindy · Diciembre 2026

Pizarra de CrossFit para Eloy y Alejandro Fairbairn. En diciembre de 2026 Eloy va por **25 Cindys** y Alejandro por **20**.

Una Cindy es un AMRAP de 20 minutos: 5 dominadas, 10 flexiones y 15 sentadillas al aire. Cada día que la anotás cuenta como una Cindy. Las rondas quedan en el historial.

Cuando guardás rondas, se parte un disco: rojo de 25 kg para Eloy, azul de 20 kg para Alejandro.

No hay cuentas, no hay servidor y no hay deploy. Es una app de Vite para abrir en el navegador del teléfono.

## Cómo correrla

```bash
npm install
npm run dev
```

Entrá a la URL que imprime Vite (suele ser http://localhost:5173). La pizarra abre directo, sin código.

## Probar en el teléfono

La computadora y el celular tienen que estar en la misma red.

```bash
npm run dev -- --host
```

Vite imprime una dirección **Network**, algo como `http://192.168.x.x:5173`. Abrila en el navegador del teléfono.

## Qué cuenta

- Solo del **1 al 31 de diciembre de 2026**. Otro mes no entra.
- Un día y una persona es una Cindy, si hay al menos una ronda.
- La meta es la cantidad de días anotados, no la suma de rondas.
- No se cargan dos Cindys el mismo día. Si entrenaron dos veces, editan el día y dejan las rondas que quieran: sigue contando como una.
- Se puede editar o borrar un día. Si cambian la fecha y ese día ya existe, no pisa el otro.

### Racha

La racha mira días seguidos del calendario, dentro de diciembre 2026, con al menos una Cindy.

- **Racha actual**, durante el mes: si hoy ya cargaste, cuenta hasta hoy hacia atrás. Si hoy todavía no, sigue viva solo si ayer sí. Un día en blanco la corta. El 1 de diciembre no se engancha con noviembre.
- **Racha más larga**: el tramo seguido más grande del mes, aunque ya se haya cortado.
- Si diciembre ya terminó, la racha actual es la que seguía el 31. Si el 31 está vacío, queda en 0.

El porcentaje es `Cindys / meta`, redondeado. Puede pasar de 100 si se van de la meta.

## Dónde se guardan los datos

Por defecto, en **este teléfono**, en `localStorage` (clave `cindy-tracker.logs.v1`). Con eso `npm run dev` funciona sin backend.

Dos teléfonos no comparten esa memoria. Lo que anota Eloy en el suyo no le aparece a Alejandro.

### Pasar la pizarra a mano

En la app, **Exportá** baja o comparte un JSON. El otro lo **Importa**. Importar mezcla: si los dos escribieron el mismo día, gana el `updatedAt` más nuevo. Importar no borra días que el archivo no trae.

### Sincronizar los dos teléfonos (Supabase)

La app no crea la cuenta. Alejandro la crea en [supabase.com](https://supabase.com) (plan gratis) y pega dos valores en los secretos del repo. Mientras no estén, cada teléfono sigue en `localStorage`.

En el SQL editor de Supabase:

```sql
create table public.cindy_board (
  id text primary key,
  logs jsonb not null default '[]'::jsonb
);

grant select, insert, update on public.cindy_board to anon;

alter table public.cindy_board enable row level security;

create policy "anon lee la pizarra"
  on public.cindy_board for select to anon using (true);

create policy "anon crea la pizarra"
  on public.cindy_board for insert to anon with check (true);

create policy "anon actualiza la pizarra"
  on public.cindy_board for update to anon using (true) with check (true);
```

Después, en el proyecto: Settings → API. Copiá la **Project URL** y la clave **anon public**. No copies `service_role`.

En GitHub: Settings → Secrets and variables → Actions, dos secretos:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Esas variables `VITE_` quedan dentro del JavaScript público. La clave anon está hecha para eso. Con las políticas de arriba, solo alcanza esta tabla: se puede leer y editar la pizarra, no el resto del proyecto. No es una contraseña. El sitio es público y no tiene código de acceso, así que cualquiera que lea el JS puede modificar la pizarra.

Para probar en la computadora, las mismas dos variables van en `.env` (no se sube a git). Hay que reiniciar `npm run dev`.

Al guardar, cada teléfono lee la pizarra remota, la mezcla con la suya y vuelve a escribir. Un día que solo cambió uno se respeta, incluso si lo borró. Si los dos editaron el mismo día, queda el `updatedAt` más nuevo. Con la pestaña abierta, se vuelve a leer cada 20 segundos. Si Supabase no responde, queda en este teléfono, se avisa en la pizarra y el próximo refresco lo reintenta.

Los gritos grabados van al bucket `shouts`. El SQL está en `supabase/shouts.sql`: Alejandro lo corre una vez en el SQL editor. No cambia la tabla `cindy_board`.

No hace falta cambiar la tabla. Las metas, los gritos y un `revision` viven dentro del mismo `logs` jsonb. Un array viejo sigue leyéndose (`revision` 0). La escritura es un `PATCH` condicional: solo pega si `logs->>revision` sigue siendo el que se leyó. Si el otro teléfono escribió en el medio, se vuelve a leer y se mezcla. No hay columna nueva.

```json
{
  "logs": [{ "date": "2026-12-01", "rounds": 12, "athleteId": "alejandro", "updatedAt": "2026-12-02T03:59:30.898Z" }],
  "goals": { "alejandro": 20, "eloy": 25 },
  "goalsUpdatedAt": "2026-12-02T12:00:00.000Z",
  "revision": 4
}
```

Las metas arrancan en 20 para Chule y 25 para Pepe. Si los dos las cambian, gana el `goalsUpdatedAt` más nuevo. "No hice ese día" no borra la clave: deja `deleted: true` y `rounds: 0` con un `updatedAt` más nuevo, para que el otro teléfono no vuelva a pintar ese día.

### Endpoint propio (alternativa)

`VITE_SHARED_STORE_URL` sigue disponible si ya tienen un servidor:

- `GET` devuelve `{ "logs": [ ... ] }`, el objeto con `goals`, o un array directo.
- `PUT` recibe `{ "logs", "goals", "goalsUpdatedAt" }` con `Content-Type: application/json`.
- CORS tiene que permitir el origen del teléfono.
- Cada log lleva `athleteId` (`eloy` o `alejandro`), `date` (`YYYY-MM-DD` de diciembre 2026), `rounds` (entero de 1 a 99) y `updatedAt` (ISO).

Si la URL lleva un token, también queda dentro del JavaScript.

## Scripts

```bash
npm install
npm run dev
npm test
npm run build
npm run preview
```

`dist/` no se sube a git.

## Carpetas

```
├── index.html
├── package.json
├── vite.config.ts
├── .env.example
├── public/favicon.svg
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── index.css
    ├── components/    pantallas, columnas y el disco que se parte
    ├── data/          localStorage y el almacén opcional
    └── domain/        fechas, rachas y metas
```
