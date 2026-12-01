# Cindy · Diciembre 2026

Pizarra de CrossFit para Eloy y Alejandro Fairbairn. En diciembre de 2026 Eloy va por **25 Cindys** y Alejandro por **20**.

Una Cindy es un AMRAP de 20 minutos: 5 dominadas, 10 flexiones y 15 sentadillas al aire. Cada día que la anotás cuenta como una Cindy. Las rondas quedan en el historial.

Cuando guardás rondas, se parte un disco: rojo de 25 kg para Eloy, azul de 20 kg para Alejandro.

No hay cuentas, no hay servidor y no hay deploy. Es una app de Vite para abrir en el navegador del teléfono.

## Cómo correrla

```bash
npm install
cp .env.example .env
```

Abrí `.env` y cambiá `VITE_ACCESS_CODE`. El valor del ejemplo es un placeholder, no un código real: pongan uno entre ustedes y no lo suban. `.env` está en `.gitignore`.

```bash
npm run dev
```

Entrá a la URL que imprime Vite (suele ser http://localhost:5173) y escribí el código.

Si cambiás el `.env`, frená el servidor y volvé a correr `npm run dev`. Vite lee las variables al arrancar.

## Probar en el teléfono

La computadora y el celular tienen que estar en la misma red.

```bash
npm run dev -- --host
```

Vite imprime una dirección **Network**, algo como `http://192.168.x.x:5173`. Abrila en el navegador del teléfono.

La primera vez pide el código. Si ya entró bien en ese navegador, no lo vuelve a pedir: queda una marca, no el código. Si cambian el código, hay que entrar de nuevo. **Cerrar pizarra** saca esa marca en ese teléfono.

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

### Almacén compartido (opcional, no incluido)

Si más adelante tienen un endpoint propio que guarde JSON, lo apuntan sin cambiar la UI:

```bash
VITE_SHARED_STORE_URL=https://su-endpoint.example/cindy
```

Contrato:

- `GET` devuelve `{ "logs": [ ... ] }` o un array directo.
- `PUT` recibe `{ "logs": [ ... ] }` con `Content-Type: application/json` y lo guarda.
- CORS tiene que permitir el origen del teléfono.
- Cada log lleva `athleteId` (`eloy` o `alejandro`), `date` (`YYYY-MM-DD` de diciembre 2026), `rounds` (entero de 1 a 99) y `updatedAt` (fecha ISO).

Ejemplo:

```json
{
  "logs": [
    {
      "athleteId": "eloy",
      "date": "2026-12-01",
      "rounds": 15,
      "updatedAt": "2026-12-01T22:00:00.000Z"
    }
  ]
}
```

Esta app no trae ese servidor, no usa un servicio pago y no se deploya a ningún lado. Si la URL no responde, la pizarra sigue con la copia local y lo dice en pantalla. Al volver a conectar, se mezclan la copia local y la remota (gana el `updatedAt` de cada día) y se intenta guardar el resultado.

Si la URL lleva un token, queda dentro del JavaScript, igual que el código de acceso.

## El código de acceso no es seguridad

No hay login. El código se compara en el navegador con `VITE_ACCESS_CODE`.

Las variables `VITE_` se meten en el JavaScript del build. Cualquiera con el link puede abrir las herramientas del navegador y leer el código. Sirve para que no entre quien solo tiene el link. No esconde los datos.

No hay un código real en el repo. Solo `.env.example`, con un placeholder.

## Scripts

```bash
npm install
npm run dev
npm test
npm run build
npm run preview
```

`npm run build` también incrusta `VITE_ACCESS_CODE` en `dist/`. Esa carpeta no se commitea. No publiques `dist/` si el código es el de verdad.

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
    └── domain/        fechas, rachas, metas y la traba del código
```
