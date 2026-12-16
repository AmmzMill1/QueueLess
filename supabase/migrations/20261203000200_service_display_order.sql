alter table services add column display_order integer;

update services as service
set display_order = ordering.position
from salons as salon,
 (values ('Regular haircut', 10), ('Beard trim', 20), ('Facial/Cleanup', 30),
         ('Hair Colour', 40), ('Hair colouring', 40), ('Head massage', 50)) as ordering(name, position)
where service.salon_id = salon.id and salon.slug = 'demo' and service.name = ordering.name;
