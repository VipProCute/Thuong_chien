# Beta coverage profit map after T262d (Modal, commit 4536254)

Same method as `coverage-f08d08e.md`: one 52-week match per seat, seed 1, player `service2` p100-c14 pinned to the seat, NPCs utility-v2, logit-v3, events/seasons/risks off. Content: T262c + T313 + T262d. Money in million VND. Source: `run-4536254-t262d-coverage.log` on the Modal volume `tc-tune-npc` (1,852 s, ~0.23 USD).

**Summary:** 97 offered seats ran, 3 refused at setup (T313), 0 crashes, 0 bankruptcies, 0 losing seats (was 10). Median profit 1,036M (predicted 958.8M); band 0.4×–2.5× = 414M–2,589M. **89/97 inside the band.** Outside: below — central_market-C19 27, new_urban-C18 169, suburban-C19 329, suburban-C01 361, industrial-C18 377; above — residential-C10 2,809, new_urban-C19 3,094, new_urban-C10 3,350. Region medians: suburban 526, central_market 944, industrial 1,054, residential 1,333, new_urban 1,560.

| Seat | Status | Revenue M | Profit M | f08d08e profit M | Ending cash M | Packs sold | Stock-out days | Band |
|---|---|---:|---:|---:|---:|---:|---:|---|
| industrial-C01 | offered | 5,000 | 721 | 388 | 1,142 | 633,795 | 316 |  |
| industrial-C02 | offered | 4,997 | 581 | 441 | 985 | 870,709 | 334 |  |
| industrial-C03 | offered | 9,553 | 1,933 | 1,363 | 2,108 | 755,307 | 333 |  |
| industrial-C04 | offered | 6,726 | 739 | 1,227 | 733 | 189,490 | 19 |  |
| industrial-C05 | offered | 11,772 | 2,573 | 492 | 2,790 | 626,552 | 299 |  |
| industrial-C06 | offered | 5,921 | 1,054 | 1,202 | 1,435 | 564,327 | 174 |  |
| industrial-C07 | offered | 5,506 | 1,375 | 10 | 1,680 | 856,155 | 345 |  |
| industrial-C08 | offered | 10,725 | 1,767 | 1,769 | 2,076 | 168,478 | 359 |  |
| industrial-C09 | offered | 6,793 | 810 | 1,271 | 941 | 161,953 | 15 |  |
| industrial-C10 | offered | 11,060 | 2,033 | -378 | 2,081 | 266,378 | 21 |  |
| industrial-C11 | offered | 9,635 | 2,008 | 1,371 | 2,166 | 445,224 | 17 |  |
| industrial-C12 | offered | 9,403 | 1,788 | 1,585 | 1,951 | 511,675 | 18 |  |
| industrial-C13 | offered | 7,993 | 963 | 957 | 1,321 | 635,867 | 147 |  |
| industrial-C14 | not offered (T313) | | | crash | | | | |
| industrial-C15 | offered | 11,332 | 1,566 | 1,565 | 1,858 | 396,179 | 358 |  |
| industrial-C16 | offered | 16,224 | 2,183 | 1,851 | 2,347 | 358,056 | 301 |  |
| industrial-C17 | offered | 5,750 | 975 | 606 | 1,211 | 139,831 | 12 |  |
| industrial-C18 | offered | 2,514 | 377 | -90 | 850 | 874,355 | 317 | below |
| industrial-C19 | offered | 2,695 | 612 | 1,064 | 980 | 22,677 | 4 |  |
| industrial-C20 | offered | 6,166 | 639 | 536 | 1,037 | 198,510 | 176 |  |
| residential-C01 | offered | 5,537 | 894 | 483 | 1,298 | 551,020 | 319 |  |
| residential-C02 | offered | 5,095 | 615 | 872 | 1,019 | 881,155 | 316 |  |
| residential-C03 | offered | 4,162 | 912 | -102 | 1,290 | 876,759 | 364 |  |
| residential-C04 | offered | 10,454 | 1,462 | 2,237 | 1,333 | 293,833 | 32 |  |
| residential-C05 | offered | 5,023 | 724 | 372 | 1,122 | 893,178 | 364 |  |
| residential-C06 | offered | 5,825 | 1,078 | 1,095 | 1,458 | 645,632 | 286 |  |
| residential-C07 | offered | 4,503 | 1,001 | 224 | 1,450 | 721,777 | 339 |  |
| residential-C08 | offered | 10,729 | 1,786 | 1,787 | 2,095 | 168,098 | 243 |  |
| residential-C09 | offered | 10,218 | 1,510 | 2,207 | 1,632 | 242,378 | 19 |  |
| residential-C10 | offered | 17,038 | 2,809 | -390 | 2,803 | 365,164 | 83 | above |
| residential-C11 | offered | 9,692 | 2,041 | 1,493 | 2,199 | 446,126 | 15 |  |
| residential-C12 | offered | 10,901 | 2,176 | 1,948 | 2,331 | 557,459 | 19 |  |
| residential-C13 | offered | 8,283 | 1,036 | 1,039 | 1,386 | 640,016 | 177 |  |
| residential-C14 | offered | 8,390 | 1,203 | 1,717 | 1,341 | 145,551 | 13 |  |
| residential-C15 | offered | 11,483 | 1,620 | 1,620 | 1,911 | 413,082 | 321 |  |
| residential-C16 | offered | 14,904 | 2,104 | 2,224 | 2,256 | 363,012 | 264 |  |
| residential-C17 | offered | 9,884 | 1,828 | 1,437 | 2,042 | 239,757 | 19 |  |
| residential-C18 | offered | 3,385 | 557 | 868 | 1,031 | 855,919 | 279 |  |
| residential-C19 | offered | 5,592 | 1,910 | 2,127 | 2,175 | 45,334 | 9 |  |
| residential-C20 | offered | 6,096 | 645 | 657 | 1,044 | 189,593 | 274 |  |
| central_market-C01 | offered | 5,058 | 801 | 223 | 1,222 | 639,377 | 332 |  |
| central_market-C02 | offered | 5,271 | 715 | 297 | 1,119 | 878,971 | 315 |  |
| central_market-C03 | offered | 3,373 | 766 | -264 | 1,181 | 874,707 | 364 |  |
| central_market-C04 | offered | 8,852 | 1,218 | 1,595 | 1,095 | 249,450 | 25 |  |
| central_market-C05 | offered | 4,686 | 668 | 156 | 1,071 | 898,295 | 364 |  |
| central_market-C06 | offered | 5,949 | 1,084 | 795 | 1,460 | 849,048 | 306 |  |
| central_market-C07 | offered | 3,785 | 766 | 632 | 1,212 | 644,149 | 344 |  |
| central_market-C08 | offered | 10,775 | 1,842 | 1,579 | 2,150 | 174,421 | 279 |  |
| central_market-C09 | offered | 6,949 | 909 | 1,119 | 1,045 | 167,420 | 14 |  |
| central_market-C10 | offered | 11,643 | 2,192 | -648 | 2,233 | 273,228 | 29 |  |
| central_market-C11 | offered | 7,101 | 1,388 | 681 | 1,558 | 327,146 | 15 |  |
| central_market-C12 | offered | 8,917 | 1,736 | 1,249 | 1,906 | 454,057 | 20 |  |
| central_market-C13 | offered | 7,903 | 1,012 | 748 | 1,373 | 631,751 | 168 |  |
| central_market-C14 | offered | 5,951 | 742 | 837 | 887 | 103,133 | 13 |  |
| central_market-C15 | offered | 11,358 | 1,639 | 1,381 | 1,932 | 390,569 | 360 |  |
| central_market-C16 | offered | 16,377 | 2,245 | 1,480 | 2,431 | 333,176 | 292 |  |
| central_market-C17 | offered | 5,530 | 979 | 346 | 1,210 | 135,181 | 9 |  |
| central_market-C18 | offered | 3,354 | 590 | -363 | 1,063 | 833,207 | 222 |  |
| central_market-C19 | offered | 1,216 | 27 | 613 | 455 | 7,301 | 347 | below |
| central_market-C20 | offered | 6,160 | 703 | 443 | 1,101 | 196,625 | 180 |  |
| new_urban-C01 | offered | 4,964 | 589 | 663 | 1,010 | 641,530 | 319 |  |
| new_urban-C02 | offered | 6,231 | 759 | 442 | 1,138 | 887,256 | 364 |  |
| new_urban-C03 | offered | 6,511 | 1,209 | -98 | 1,314 | 844,787 | 364 |  |
| new_urban-C04 | offered | 13,649 | 1,884 | 3,045 | 1,744 | 386,657 | 50 |  |
| new_urban-C05 | offered | 4,600 | 451 | 316 | 853 | 897,745 | 364 |  |
| new_urban-C06 | offered | 5,572 | 710 | 1,060 | 1,095 | 895,725 | 364 |  |
| new_urban-C07 | offered | 3,610 | 514 | 112 | 958 | 616,846 | 362 |  |
| new_urban-C08 | offered | 10,742 | 1,649 | 1,730 | 1,957 | 169,299 | 355 |  |
| new_urban-C09 | offered | 12,526 | 1,780 | 2,731 | 1,893 | 299,340 | 23 |  |
| new_urban-C10 | offered | 19,866 | 3,350 | -461 | 3,321 | 421,628 | 184 | above |
| new_urban-C11 | offered | 10,580 | 2,110 | 1,536 | 2,259 | 486,844 | 23 |  |
| new_urban-C12 | offered | 12,800 | 2,015 | 2,300 | 2,176 | 726,559 | 140 |  |
| new_urban-C13 | offered | 7,261 | 948 | 1,042 | 1,254 | 485,311 | 256 |  |
| new_urban-C14 | offered | 21,803 | 2,316 | 3,206 | 2,388 | 382,991 | 173 |  |
| new_urban-C15 | offered | 11,406 | 1,472 | 1,583 | 1,765 | 425,304 | 349 |  |
| new_urban-C16 | offered | 18,731 | 2,251 | 2,365 | 2,478 | 472,792 | 302 |  |
| new_urban-C17 | offered | 12,966 | 1,931 | 1,781 | 2,125 | 315,752 | 33 |  |
| new_urban-C18 | offered | 2,073 | 169 | 1,447 | 602 | 891,919 | 355 | below |
| new_urban-C19 | offered | 8,643 | 3,094 | 60 | 3,329 | 73,843 | 14 | above |
| new_urban-C20 | offered | 6,099 | 505 | 586 | 905 | 188,649 | 202 |  |
| suburban-C01 | offered | 3,028 | 361 | -50 | 794 | 365,228 | 40 | below |
| suburban-C02 | offered | 3,848 | 522 | 442 | 883 | 459,641 | 105 |  |
| suburban-C03 | offered | 4,635 | 1,081 | 514 | 1,430 | 806,398 | 290 |  |
| suburban-C04 | offered | 4,762 | 445 | 758 | 570 | 134,393 | 19 |  |
| suburban-C05 | offered | 6,976 | 1,396 | 516 | 1,735 | 732,040 | 317 |  |
| suburban-C06 | not offered (T313) | | | crash | | | | |
| suburban-C07 | offered | 3,733 | 778 | 600 | 1,223 | 623,450 | 307 |  |
| suburban-C08 | offered | 10,730 | 1,859 | 1,823 | 2,168 | 165,133 | 330 |  |
| suburban-C09 | offered | 4,983 | 530 | 833 | 715 | 118,994 | 13 |  |
| suburban-C10 | offered | 7,790 | 1,362 | 121 | 1,433 | 187,540 | 21 |  |
| suburban-C11 | offered | 3,601 | 485 | 216 | 777 | 168,635 | 11 |  |
| suburban-C12 | offered | 3,598 | 426 | 277 | 713 | 193,764 | 14 |  |
| suburban-C13 | offered | 3,425 | 419 | 387 | 799 | 280,559 | 14 |  |
| suburban-C14 | not offered (T313) | | | crash | | | | |
| suburban-C15 | offered | 10,538 | 1,326 | 1,287 | 1,636 | 351,929 | 316 |  |
| suburban-C16 | offered | 11,421 | 1,573 | 1,637 | 1,745 | 263,165 | 291 |  |
| suburban-C17 | offered | 3,515 | 457 | 180 | 750 | 85,476 | 8 |  |
| suburban-C18 | offered | 4,133 | 687 | 583 | 943 | 149,156 | 7 |  |
| suburban-C19 | offered | 1,842 | 329 | 778 | 741 | 16,380 | 2 | below |
| suburban-C20 | offered | 4,049 | 457 | 322 | 866 | 126,878 | 6 |  |
