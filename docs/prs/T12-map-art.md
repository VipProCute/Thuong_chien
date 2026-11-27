T12 An Phu city map render (Blender) for the setup screen
Scope: docs/design/assets/ (an-phu-map.png, src/an-phu-map.blend, src/build_an_phu_map.py, an-phu-map-preview.md), apps/web/public/assets/an-phu-map.png
What: 1600x1120 straight top-down Cycles render aligned to the 1000x700 map viewBox (x*1.6 px). Industrial park with gable/sawtooth sheds, containers, trucks and a factory gate with 3 striped-awning shophouses; dense nha ong residential with alleys; market hall with a ring of stalls; mid-rise new town with park; peri-urban rice strips; one continuous river with embankments, bridges and boats; asphalt roads with markings; no text. Pass 2 after coordinator review of pass 1 (cube buildings, smeared shadows, river bulges).
Tests: coordinator viewed the PNG; worker measured river and road positions within a few px of the README coordinates; clear zones kept under the five industrial pins
Limits: two sharp river elbows follow the README path; hard river-mouth edge; clear zones only for the five listed pins
Worker: claude-sonnet-5-5 with Blender MCP (Ponytail lite) - Reviewer: coordinator
