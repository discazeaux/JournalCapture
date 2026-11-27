-- Fonction publique d'agrégation des pièges actifs par maille d'environ 1 km x 1 km.
-- Aucune adresse, aucun nom ni aucune coordonnée exacte n'est renvoyée au client.
-- Astuce confidentialité : passez HAVING count(*) >= 2 si vous souhaitez masquer les pièges isolés.

create or replace function public.get_densite_pieges_publique()
returns table (
  lat_centre double precision,
  lng_centre double precision,
  lat_min double precision,
  lat_max double precision,
  lng_min double precision,
  lng_max double precision,
  nb_pieges integer,
  nb_personnels integer,
  nb_tiers integer
)
language sql
security definer
set search_path = public
as $$
  with grille as (
    select
      floor(latitude / 0.009) as cell_lat,
      floor(longitude / 0.013) as cell_lng,
      coalesce(tiers, false) as est_tiers
    from public.postes_pieges
    where actif = true
      and latitude is not null
      and longitude is not null
      and latitude between -90 and 90
      and longitude between -180 and 180
  )
  select
    (cell_lat + 0.5) * 0.009 as lat_centre,
    (cell_lng + 0.5) * 0.013 as lng_centre,
    cell_lat * 0.009 as lat_min,
    (cell_lat + 1) * 0.009 as lat_max,
    cell_lng * 0.013 as lng_min,
    (cell_lng + 1) * 0.013 as lng_max,
    count(*)::integer as nb_pieges,
    count(*) filter (where not est_tiers)::integer as nb_personnels,
    count(*) filter (where est_tiers)::integer as nb_tiers
  from grille
  group by cell_lat, cell_lng
  having count(*) >= 1
  order by nb_pieges desc;
$$;

revoke all on function public.get_densite_pieges_publique() from public;
grant execute on function public.get_densite_pieges_publique() to anon, authenticated;
