# Beta coverage profit map after T262e (Modal, candidate commit 8dce662)

Same method as `coverage-4536254.md` (one 52-week match per seat, seed 1, `service2` p100-c14 pinned, utility-v2 NPCs, logit-v3, events/seasons/risks off). Content: T262d + T262e. Source: `run-8dce662-t262e-coverage.log` on volume `tc-tune-npc` (2,735 s, ~0.34 USD).

**Summary:** 97 offered, 3 refused at setup, 0 crashes, 0 bankruptcies, 0 losing seats. Median 1,058M; band 423M–2,646M; min 116M, max 2,507M. **95/97 inside** (was 89/97). Outside, below: central_market-C19 116M (was 27M), suburban-C13 419M (4M under the floor; it was 419M and inside before because the median rose).

| Seat | Status | Revenue M | Profit M | T262d profit M | Ending cash M | Packs sold | Stock-out days | Band |
|---|---|---:|---:|---:|---:|---:|---:|---|
| industrial-C01 | offered | 5,000 | 721 | 721 | 1,142 | 633,805 | 316 |  |
| industrial-C02 | offered | 5,295 | 658 | 581 | 1,062 | 873,642 | 340 |  |
| industrial-C03 | offered | 9,223 | 1,871 | 1,933 | 2,149 | 773,444 | 361 |  |
| industrial-C04 | offered | 6,726 | 739 | 739 | 733 | 189,492 | 19 |  |
| industrial-C05 | offered | 11,497 | 2,500 | 2,573 | 2,731 | 618,724 | 283 |  |
| industrial-C06 | offered | 5,937 | 1,058 | 1,054 | 1,439 | 565,492 | 173 |  |
| industrial-C07 | offered | 7,708 | 2,219 | 1,375 | 2,531 | 885,158 | 322 |  |
| industrial-C08 | offered | 10,720 | 1,766 | 1,767 | 2,075 | 168,017 | 359 |  |
| industrial-C09 | offered | 6,793 | 810 | 810 | 938 | 161,943 | 15 |  |
| industrial-C10 | offered | 11,058 | 2,033 | 2,033 | 2,079 | 266,391 | 21 |  |
| industrial-C11 | offered | 9,635 | 2,008 | 2,008 | 2,166 | 445,222 | 17 |  |
| industrial-C12 | offered | 9,403 | 1,788 | 1,788 | 1,947 | 511,668 | 18 |  |
| industrial-C13 | offered | 7,995 | 963 | 963 | 1,319 | 636,047 | 144 |  |
| industrial-C14 | not offered (T313) | | | | | | | |
| industrial-C15 | offered | 11,337 | 1,567 | 1,566 | 1,859 | 393,406 | 357 |  |
| industrial-C16 | offered | 16,224 | 2,183 | 2,183 | 2,347 | 358,056 | 301 |  |
| industrial-C17 | offered | 5,750 | 975 | 975 | 1,211 | 139,831 | 12 |  |
| industrial-C18 | offered | 3,199 | 848 | 377 | 1,325 | 851,717 | 282 |  |
| industrial-C19 | offered | 2,695 | 612 | 612 | 980 | 22,677 | 4 |  |
| industrial-C20 | offered | 6,160 | 638 | 639 | 1,036 | 197,859 | 146 |  |
| residential-C01 | offered | 5,537 | 894 | 894 | 1,298 | 551,020 | 319 |  |
| residential-C02 | offered | 5,111 | 622 | 615 | 1,025 | 886,065 | 327 |  |
| residential-C03 | offered | 4,110 | 908 | 912 | 1,317 | 880,721 | 364 |  |
| residential-C04 | offered | 10,453 | 1,462 | 1,462 | 1,333 | 293,805 | 32 |  |
| residential-C05 | offered | 5,023 | 724 | 724 | 1,122 | 893,178 | 364 |  |
| residential-C06 | offered | 5,912 | 1,097 | 1,078 | 1,477 | 648,477 | 281 |  |
| residential-C07 | offered | 5,041 | 1,224 | 1,001 | 1,615 | 853,520 | 358 |  |
| residential-C08 | offered | 10,729 | 1,786 | 1,786 | 2,095 | 168,177 | 242 |  |
| residential-C09 | offered | 10,218 | 1,510 | 1,510 | 1,632 | 242,378 | 19 |  |
| residential-C10 | offered | 13,728 | 2,507 | 2,809 | 2,542 | 331,467 | 29 |  |
| residential-C11 | offered | 9,692 | 2,041 | 2,041 | 2,200 | 446,125 | 15 |  |
| residential-C12 | offered | 10,901 | 2,175 | 2,176 | 2,330 | 557,462 | 19 |  |
| residential-C13 | offered | 8,306 | 1,040 | 1,036 | 1,392 | 639,682 | 191 |  |
| residential-C14 | offered | 8,391 | 1,204 | 1,203 | 1,342 | 145,566 | 13 |  |
| residential-C15 | offered | 11,483 | 1,620 | 1,620 | 1,911 | 413,099 | 320 |  |
| residential-C16 | offered | 14,904 | 2,104 | 2,104 | 2,256 | 363,012 | 264 |  |
| residential-C17 | offered | 9,884 | 1,814 | 1,828 | 2,028 | 239,753 | 19 |  |
| residential-C18 | offered | 2,808 | 805 | 557 | 1,281 | 876,285 | 234 |  |
| residential-C19 | offered | 5,592 | 1,910 | 1,910 | 2,175 | 45,334 | 9 |  |
| residential-C20 | offered | 6,093 | 644 | 645 | 1,043 | 189,081 | 240 |  |
| central_market-C01 | offered | 5,562 | 951 | 801 | 1,352 | 551,650 | 279 |  |
| central_market-C02 | offered | 5,175 | 687 | 715 | 1,091 | 885,807 | 334 |  |
| central_market-C03 | offered | 4,102 | 945 | 766 | 1,323 | 875,620 | 364 |  |
| central_market-C04 | offered | 8,852 | 1,218 | 1,218 | 1,096 | 249,450 | 25 |  |
| central_market-C05 | offered | 4,688 | 672 | 668 | 1,075 | 898,295 | 364 |  |
| central_market-C06 | offered | 5,771 | 1,000 | 1,084 | 1,384 | 865,445 | 311 |  |
| central_market-C07 | offered | 3,823 | 779 | 766 | 1,224 | 647,109 | 338 |  |
| central_market-C08 | offered | 10,782 | 1,844 | 1,842 | 2,151 | 175,194 | 282 |  |
| central_market-C09 | offered | 6,949 | 909 | 909 | 1,045 | 167,420 | 14 |  |
| central_market-C10 | offered | 11,643 | 2,162 | 2,192 | 2,202 | 273,196 | 29 |  |
| central_market-C11 | offered | 7,101 | 1,388 | 1,388 | 1,558 | 327,157 | 15 |  |
| central_market-C12 | offered | 8,917 | 1,737 | 1,736 | 1,907 | 453,995 | 20 |  |
| central_market-C13 | offered | 7,903 | 1,012 | 1,012 | 1,373 | 631,858 | 179 |  |
| central_market-C14 | offered | 5,952 | 742 | 742 | 888 | 103,142 | 13 |  |
| central_market-C15 | offered | 11,391 | 1,643 | 1,639 | 1,934 | 398,893 | 362 |  |
| central_market-C16 | offered | 11,417 | 1,599 | 2,245 | 1,767 | 265,009 | 265 |  |
| central_market-C17 | offered | 5,530 | 979 | 979 | 1,210 | 135,182 | 9 |  |
| central_market-C18 | offered | 3,095 | 872 | 590 | 1,348 | 831,355 | 248 |  |
| central_market-C19 | offered | 1,414 | 116 | 27 | 546 | 8,741 | 352 | below |
| central_market-C20 | offered | 6,162 | 703 | 703 | 1,101 | 196,847 | 164 |  |
| new_urban-C01 | offered | 4,964 | 589 | 589 | 1,010 | 641,530 | 319 |  |
| new_urban-C02 | offered | 6,231 | 759 | 759 | 1,138 | 887,256 | 364 |  |
| new_urban-C03 | offered | 6,142 | 1,117 | 1,209 | 1,289 | 854,075 | 363 |  |
| new_urban-C04 | offered | 13,650 | 1,884 | 1,884 | 1,745 | 386,568 | 51 |  |
| new_urban-C05 | offered | 4,600 | 451 | 451 | 853 | 897,745 | 364 |  |
| new_urban-C06 | offered | 5,572 | 710 | 710 | 1,095 | 895,725 | 364 |  |
| new_urban-C07 | offered | 3,631 | 522 | 514 | 969 | 618,552 | 362 |  |
| new_urban-C08 | offered | 10,742 | 1,649 | 1,649 | 1,957 | 169,294 | 358 |  |
| new_urban-C09 | offered | 12,526 | 1,774 | 1,780 | 1,888 | 299,342 | 23 |  |
| new_urban-C10 | offered | 13,956 | 2,344 | 3,350 | 2,354 | 282,852 | 102 |  |
| new_urban-C11 | offered | 10,580 | 2,110 | 2,110 | 2,260 | 486,836 | 23 |  |
| new_urban-C12 | offered | 12,795 | 2,019 | 2,015 | 2,178 | 726,395 | 138 |  |
| new_urban-C13 | offered | 7,221 | 925 | 948 | 1,238 | 482,326 | 257 |  |
| new_urban-C14 | offered | 21,809 | 2,317 | 2,316 | 2,389 | 382,926 | 167 |  |
| new_urban-C15 | offered | 11,389 | 1,460 | 1,472 | 1,753 | 424,659 | 343 |  |
| new_urban-C16 | offered | 18,731 | 2,251 | 2,251 | 2,478 | 472,792 | 302 |  |
| new_urban-C17 | offered | 12,967 | 1,936 | 1,931 | 2,129 | 315,752 | 32 |  |
| new_urban-C18 | offered | 2,872 | 678 | 169 | 1,115 | 891,357 | 359 |  |
| new_urban-C19 | offered | 6,431 | 2,134 | 3,094 | 2,385 | 53,281 | 11 |  |
| new_urban-C20 | offered | 6,100 | 505 | 505 | 905 | 188,559 | 232 |  |
| suburban-C01 | offered | 3,782 | 530 | 361 | 954 | 448,003 | 221 |  |
| suburban-C02 | offered | 3,753 | 495 | 522 | 859 | 449,127 | 112 |  |
| suburban-C03 | offered | 4,603 | 1,063 | 1,081 | 1,423 | 800,505 | 304 |  |
| suburban-C04 | offered | 4,762 | 445 | 445 | 570 | 134,395 | 19 |  |
| suburban-C05 | offered | 6,933 | 1,378 | 1,396 | 1,728 | 741,669 | 337 |  |
| suburban-C06 | not offered (T313) | | | | | | | |
| suburban-C07 | offered | 4,393 | 1,065 | 778 | 1,472 | 647,528 | 310 |  |
| suburban-C08 | offered | 10,727 | 1,858 | 1,859 | 2,167 | 164,912 | 330 |  |
| suburban-C09 | offered | 4,983 | 530 | 530 | 715 | 118,994 | 13 |  |
| suburban-C10 | offered | 7,792 | 1,363 | 1,362 | 1,433 | 187,590 | 18 |  |
| suburban-C11 | offered | 3,601 | 485 | 485 | 777 | 168,633 | 12 |  |
| suburban-C12 | offered | 3,598 | 426 | 426 | 713 | 193,764 | 14 |  |
| suburban-C13 | offered | 3,425 | 419 | 419 | 801 | 280,556 | 14 | below |
| suburban-C14 | not offered (T313) | | | | | | | |
| suburban-C15 | offered | 10,537 | 1,326 | 1,326 | 1,636 | 351,944 | 316 |  |
| suburban-C16 | offered | 11,421 | 1,573 | 1,573 | 1,745 | 263,165 | 291 |  |
| suburban-C17 | offered | 3,515 | 457 | 457 | 750 | 85,476 | 8 |  |
| suburban-C18 | offered | 4,129 | 736 | 687 | 1,001 | 149,096 | 6 |  |
| suburban-C19 | offered | 2,716 | 713 | 329 | 1,096 | 21,732 | 3 |  |
| suburban-C20 | offered | 4,049 | 457 | 457 | 866 | 126,878 | 6 |  |
