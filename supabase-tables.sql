create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  email text,
  full_name text,
  avatar_url text,
  created_at timestamptz default now()
);

create table public.balkons (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  ad text default 'Balkonum',
  city text,
  lat float,
  lon float,
  direction text,
  floor text,
  size text,
  image_url text,
  created_at timestamptz default now()
);

create table public.analyses (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  balkon_id uuid references public.balkons(id) on delete cascade,
  result jsonb,
  solar_data jsonb,
  weather_data jsonb,
  created_at timestamptz default now()
);

create table public.plants (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  balkon_id uuid references public.balkons(id) on delete cascade,
  name text,
  emoji text,
  planted_at date,
  watering_days int default 2,
  last_watered timestamptz,
  notes text,
  created_at timestamptz default now()
);

alter table public.profiles enable row level security;
alter table public.balkons enable row level security;
alter table public.analyses enable row level security;
alter table public.plants enable row level security;

create policy "Kendi profilini gor" on profiles for all using (auth.uid() = id);
create policy "Kendi balkonlarini gor" on balkons for all using (auth.uid() = user_id);
create policy "Kendi analizlerini gor" on analyses for all using (auth.uid() = user_id);
create policy "Kendi bitkilerini gor" on plants for all using (auth.uid() = user_id);

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
