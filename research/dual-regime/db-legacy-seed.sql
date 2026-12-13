-- Seed legacy MNOP before upgrade.
insert into starship_private.books(id,recovery) values
('11111111-1111-4111-8111-111111111111',sha256(convert_to('fixture-a','UTF8'))),
('22222222-2222-4222-8222-222222222222',sha256(convert_to('fixture-b','UTF8')));
insert into starship_private.devices(book,secret) values
('11111111-1111-4111-8111-111111111111',sha256(convert_to(repeat('a',64),'UTF8'))),
('11111111-1111-4111-8111-111111111111',sha256(convert_to(repeat('b',64),'UTF8'))),
('22222222-2222-4222-8222-222222222222',sha256(convert_to(repeat('c',64),'UTF8')));
insert into starship_private.performance_factors(book,tail,percent) values
('11111111-1111-4111-8111-111111111111','PS-MBB',2.5),
('22222222-2222-4222-8222-222222222222','PS-MBB',4.0);
