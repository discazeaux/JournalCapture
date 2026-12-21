ALTER TABLE public.captures
  ADD COLUMN IF NOT EXISTS vv_fondatrices integer NOT NULL DEFAULT 0 CHECK (vv_fondatrices >= 0),
  ADD COLUMN IF NOT EXISTS vv_ouvrieres integer NOT NULL DEFAULT 0 CHECK (vv_ouvrieres >= 0),
  ADD CONSTRAINT captures_vv_castes_le_total
    CHECK (vv_fondatrices + vv_ouvrieres <= nombre);