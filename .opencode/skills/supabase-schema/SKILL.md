# Supabase Schema

Work with Supabase migrations, RLS policies, and config.

## Key paths

- `supabase/config.toml` — CLI project config
- `src/types/supabase.ts` — generated TypeScript types
- `src/lib/supabase.ts` — client singleton
- `scripts/migrate-supabase.js` — apply migrations
- `scripts/create-dump.js` — create DB dump
- `scripts/apply-migration.js` — apply single migration
- `backup_data.sql`, `migration_backup.sql`, `backup_shema.sql` — backups

## Workflow

1. To create a new migration: `supabase migration new <name>` (from project root).
2. After writing migration SQL, regenerate types: `supabase gen types typescript --local > src/types/supabase.ts`.
3. Apply locally: `supabase db reset` or `npx supabase migration up`.
4. For production: commit migration files, then apply via `scripts/apply-migration.js`.

## RLS policies

- Always enable RLS on new tables: `alter table ... enable row level security`.
- Policies live in migration SQL files, not in dashboard.
- Roles used in the app: `user`, `moderator`, `admin` (see `src/composables/useAuth.ts`).
- Realtime / subscriptions: check `src/composables/useRoom.ts` and `useClassRooms.ts` for channel conventions.
