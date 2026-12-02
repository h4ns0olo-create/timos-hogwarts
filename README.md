# TIMOs · Ministerio de Magia

Web de los TIMOs del rol de Hogwarts. Los alumnos hacen sus exámenes desde el móvil sin necesitar ninguna cuenta; los profesores preparan y corrigen desde la Sala de Profesores; el desarrollador lo controla todo desde su despacho.

| Página | Para quién |
| --- | --- |
| `/` | Alumnos: portada, exámenes y carta del Ministerio |
| `/profesores.html` | Profesores (entran con su contraseña) |
| `/admin.html` | Desarrollador (resumen por casas, códigos, simulacros, tiempo extra) |

Funciona en **Cloudflare** (Workers + base de datos D1), en el plan gratuito.

## Cómo está hecho

- `src/config.js`: fechas, horarios, profesores, duración, plazos y pauta. **Aquí se cambia casi todo.**
- `src/worker.js`: el servidor (API). Corrige la teoría, controla los tiempos y arma la carta.
- `migrations/`: estructura de la base de datos.
- `public/`: las páginas (HTML, CSS y JavaScript sin compilar).

Las contraseñas **no están en el código**. Se guardan como secretos de Cloudflare:

| Secreto | Qué es |
| --- | --- |
| `PROF_KEYS` | JSON con cada contraseña de profesor y sus asignaturas, por ejemplo `{"VaritaVeloz47":["duelo"],"PergaminoAntiguo75":["historia","encantamientos"]}` |
| `ADMIN_PASSWORD` | Contraseña del despacho del desarrollador |
| `SESSION_SECRET` | Texto largo aleatorio para firmar las sesiones |

Ids de asignatura: `historia`, `alquimia`, `duelo`, `encantamientos`, `muggles`, `transformaciones`, `dcao`, `aparicion`, `herbologia`, `astronomia`, `adivinacion`, `pociones`, `vuelo`, `criaturas`.

## Probar en tu ordenador

```bash
npm install
```

Crea un archivo `.dev.vars` (no se sube a git) con los tres secretos:

```
PROF_KEYS='{"VaritaVeloz47":["duelo"]}'
ADMIN_PASSWORD='la-que-quieras'
SESSION_SECRET='un-texto-largo-y-aleatorio'
```

```bash
npm run db:local
```

```bash
npm run dev
```

Abre http://localhost:8787.

## Publicar en Cloudflare

1. Crea una cuenta gratuita en https://dash.cloudflare.com.
2. Inicia sesión desde la terminal:

```bash
npx wrangler login
```

3. Crea la base de datos y copia el `database_id` que te devuelve dentro de `wrangler.jsonc`:

```bash
npx wrangler d1 create timos
```

4. Crea las tablas en la base de datos de Cloudflare:

```bash
npm run db:remote
```

5. Guarda los tres secretos (te pedirá el valor de cada uno):

```bash
npx wrangler secret put PROF_KEYS
```

```bash
npx wrangler secret put ADMIN_PASSWORD
```

```bash
npx wrangler secret put SESSION_SECRET
```

6. Publica:

```bash
npm run deploy
```

La web quedará en `https://timos-hogwarts.<tu-subdominio>.workers.dev`.

## Durante los TIMOs

- **Simulacro:** en el despacho → Exámenes → «Abrir ahora» abre una asignatura en ese momento. Después, «Volver al horario» y «Borrar exámenes».
- **Alguien perdió su código:** despacho → Alumnos → busca su nombre.
- **Se le cayó internet a alguien:** despacho → Exámenes → «Dar tiempo extra». Sus respuestas se guardan solas cada 15 segundos.
- **Ausencia justificada:** la marca el profesor en la pestaña Corregir, o tú desde la Sala de Profesores (todas).
- **Puntos de las casas:** despacho → Resumen muestra cuántas E, S, A… y no presentados tiene cada casa.
