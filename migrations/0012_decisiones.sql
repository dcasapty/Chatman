-- «No aplica» y «son la misma» ya se escriben desde el panel: queda quién lo decidió y cuándo.
ALTER TABLE no_aplica ADD COLUMN quien TEXT NOT NULL DEFAULT '';
ALTER TABLE alias ADD COLUMN quien TEXT NOT NULL DEFAULT '';
ALTER TABLE alias ADD COLUMN cuando TEXT NOT NULL DEFAULT '';
