T10c UI data components and @tc/ui composite exports
Scope: packages/ui/src/composites/data.ts, packages/ui/src/composites/data/, packages/ui/src/index.ts
What: AlertCard (priority 1-3, onOpen cluster, selected), DataTable with aria-sort, right-aligned tabular numbers, row highlight, sticky header, CardList phone variant; Drawer (side on desktop, bottom sheet on phone, focus trap, Escape, focus return); MapPin with selected/stock-out/competitor shape+colour and Minimap; Empty/Loading/Error states; StatDelta. index.ts now re-exports shell and data composites.
Tests: npm test -w packages/ui -> 3 files passed incl. sort comparator (numbers, Vietnamese localeCompare, stable ties); typecheck clean (coordinator run)
Limits: phone card layout is chosen by the consumer; drawer assumes a 56px desktop subbar; first run started on Gemini and was stopped (account ban), redone on GPT
Worker: gpt-6.1-terra (Ponytail lite) - Reviewer: coordinator
