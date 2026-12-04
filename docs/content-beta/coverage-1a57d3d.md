# Beta coverage after T262g (Modal, candidate commit 1a57d3d)

Same method as `coverage-8dce662.md`. Content: T262e + T262g (supplier β 60,000). Source `run-1a57d3d-t262g-coverage.log`.

**Summary:** 97 offered, 0 crashes, 0 bankruptcies, 0 losing. Median 1,058M, band 423–2,646M, range 115–2,589M; 95/97 inside (central_market-C19 deliberate weak seat, suburban-C13 1 % under). This table is the per-seat par used in `docs/design/scoring-options.md`.

| Seat | Status | Revenue M | Profit M | Ending cash M | Packs sold | Stock-out days |
|---|---|---:|---:|---:|---:|---:|
| industrial-C01 | offered | 5,000 | 721 | 1,142 | 633,805 | 316 |
| industrial-C02 | offered | 5,279 | 658 | 1,063 | 869,882 | 340 |
| industrial-C03 | offered | 9,223 | 1,871 | 2,149 | 773,444 | 361 |
| industrial-C04 | offered | 6,726 | 739 | 733 | 189,492 | 19 |
| industrial-C05 | offered | 11,829 | 2,589 | 2,807 | 628,573 | 287 |
| industrial-C06 | offered | 5,937 | 1,058 | 1,439 | 565,492 | 173 |
| industrial-C07 | offered | 7,707 | 2,219 | 2,532 | 884,534 | 318 |
| industrial-C08 | offered | 10,721 | 1,766 | 2,076 | 168,111 | 359 |
| industrial-C09 | offered | 6,793 | 810 | 938 | 161,948 | 15 |
| industrial-C10 | offered | 11,059 | 2,033 | 2,080 | 266,387 | 21 |
| industrial-C11 | offered | 9,635 | 2,008 | 2,166 | 445,222 | 17 |
| industrial-C12 | offered | 9,403 | 1,788 | 1,949 | 511,672 | 18 |
| industrial-C13 | offered | 7,994 | 963 | 1,324 | 635,701 | 146 |
| industrial-C14 | not offered | | | | | |
| industrial-C15 | offered | 11,336 | 1,567 | 1,859 | 394,990 | 357 |
| industrial-C16 | offered | 16,224 | 2,183 | 2,347 | 358,056 | 301 |
| industrial-C17 | offered | 5,750 | 975 | 1,211 | 139,831 | 12 |
| industrial-C18 | offered | 3,199 | 848 | 1,325 | 851,719 | 282 |
| industrial-C19 | offered | 2,695 | 612 | 980 | 22,677 | 4 |
| industrial-C20 | offered | 6,162 | 639 | 1,037 | 198,076 | 141 |
| residential-C01 | offered | 5,537 | 894 | 1,298 | 551,020 | 319 |
| residential-C02 | offered | 5,111 | 622 | 1,025 | 886,064 | 327 |
| residential-C03 | offered | 4,112 | 908 | 1,319 | 880,785 | 364 |
| residential-C04 | offered | 10,453 | 1,462 | 1,333 | 293,805 | 32 |
| residential-C05 | offered | 5,023 | 724 | 1,122 | 893,178 | 364 |
| residential-C06 | offered | 5,912 | 1,097 | 1,477 | 648,477 | 281 |
| residential-C07 | offered | 5,041 | 1,224 | 1,615 | 853,520 | 358 |
| residential-C08 | offered | 10,729 | 1,786 | 2,095 | 168,177 | 242 |
| residential-C09 | offered | 10,218 | 1,510 | 1,632 | 242,378 | 19 |
| residential-C10 | offered | 13,729 | 2,507 | 2,542 | 331,492 | 29 |
| residential-C11 | offered | 9,692 | 2,041 | 2,200 | 446,125 | 15 |
| residential-C12 | offered | 10,901 | 2,175 | 2,330 | 557,462 | 19 |
| residential-C13 | offered | 8,306 | 1,040 | 1,392 | 639,682 | 191 |
| residential-C14 | offered | 8,391 | 1,204 | 1,341 | 145,563 | 13 |
| residential-C15 | offered | 11,483 | 1,620 | 1,911 | 413,096 | 320 |
| residential-C16 | offered | 14,904 | 2,104 | 2,256 | 363,012 | 264 |
| residential-C17 | offered | 9,885 | 1,818 | 2,032 | 239,758 | 19 |
| residential-C18 | offered | 2,808 | 805 | 1,281 | 876,282 | 234 |
| residential-C19 | offered | 5,592 | 1,910 | 2,175 | 45,334 | 9 |
| residential-C20 | offered | 6,092 | 644 | 1,043 | 189,015 | 237 |
| central_market-C01 | offered | 5,563 | 950 | 1,351 | 552,452 | 279 |
| central_market-C02 | offered | 5,176 | 687 | 1,090 | 884,230 | 340 |
| central_market-C03 | offered | 4,085 | 933 | 1,325 | 872,413 | 364 |
| central_market-C04 | offered | 8,852 | 1,218 | 1,096 | 249,450 | 25 |
| central_market-C05 | offered | 4,691 | 673 | 1,076 | 898,295 | 364 |
| central_market-C06 | offered | 5,771 | 1,000 | 1,384 | 865,443 | 311 |
| central_market-C07 | offered | 3,823 | 779 | 1,224 | 647,109 | 338 |
| central_market-C08 | offered | 10,782 | 1,844 | 2,151 | 175,414 | 285 |
| central_market-C09 | offered | 6,949 | 909 | 1,045 | 167,420 | 14 |
| central_market-C10 | offered | 11,642 | 2,164 | 2,205 | 273,194 | 29 |
| central_market-C11 | offered | 7,101 | 1,388 | 1,558 | 327,157 | 15 |
| central_market-C12 | offered | 8,917 | 1,737 | 1,907 | 453,995 | 20 |
| central_market-C13 | offered | 7,903 | 1,012 | 1,373 | 631,929 | 177 |
| central_market-C14 | offered | 5,951 | 742 | 888 | 103,137 | 13 |
| central_market-C15 | offered | 11,390 | 1,642 | 1,934 | 398,954 | 362 |
| central_market-C16 | offered | 11,417 | 1,599 | 1,767 | 265,009 | 265 |
| central_market-C17 | offered | 5,530 | 979 | 1,210 | 135,182 | 9 |
| central_market-C18 | offered | 3,097 | 872 | 1,350 | 832,286 | 244 |
| central_market-C19 | offered | 1,412 | 115 | 542 | 8,637 | 352 |
| central_market-C20 | offered | 6,162 | 703 | 1,101 | 196,847 | 164 |
| new_urban-C01 | offered | 4,964 | 589 | 1,010 | 641,530 | 319 |
| new_urban-C02 | offered | 6,231 | 759 | 1,138 | 887,256 | 364 |
| new_urban-C03 | offered | 6,147 | 1,118 | 1,290 | 854,097 | 363 |
| new_urban-C04 | offered | 13,650 | 1,884 | 1,745 | 386,570 | 51 |
| new_urban-C05 | offered | 4,600 | 451 | 853 | 897,745 | 364 |
| new_urban-C06 | offered | 5,572 | 710 | 1,095 | 895,725 | 364 |
| new_urban-C07 | offered | 3,631 | 522 | 969 | 618,552 | 362 |
| new_urban-C08 | offered | 10,742 | 1,649 | 1,957 | 169,294 | 358 |
| new_urban-C09 | offered | 12,526 | 1,774 | 1,888 | 299,342 | 23 |
| new_urban-C10 | offered | 13,954 | 2,348 | 2,357 | 282,653 | 105 |
| new_urban-C11 | offered | 10,580 | 2,110 | 2,260 | 486,836 | 23 |
| new_urban-C12 | offered | 12,795 | 2,019 | 2,178 | 726,395 | 138 |
| new_urban-C13 | offered | 7,220 | 925 | 1,240 | 482,267 | 257 |
| new_urban-C14 | offered | 21,809 | 2,317 | 2,389 | 382,939 | 167 |
| new_urban-C15 | offered | 11,389 | 1,460 | 1,753 | 424,659 | 343 |
| new_urban-C16 | offered | 18,731 | 2,251 | 2,478 | 472,792 | 302 |
| new_urban-C17 | offered | 12,967 | 1,936 | 2,128 | 315,749 | 32 |
| new_urban-C18 | offered | 2,872 | 678 | 1,115 | 891,356 | 359 |
| new_urban-C19 | offered | 6,431 | 2,134 | 2,385 | 53,281 | 11 |
| new_urban-C20 | offered | 6,100 | 505 | 905 | 188,559 | 232 |
| suburban-C01 | offered | 3,795 | 533 | 958 | 449,217 | 229 |
| suburban-C02 | offered | 3,752 | 495 | 859 | 449,123 | 112 |
| suburban-C03 | offered | 4,603 | 1,063 | 1,423 | 800,505 | 304 |
| suburban-C04 | offered | 4,762 | 445 | 570 | 134,395 | 19 |
| suburban-C05 | offered | 6,933 | 1,378 | 1,728 | 741,669 | 337 |
| suburban-C06 | not offered | | | | | |
| suburban-C07 | offered | 4,364 | 1,063 | 1,465 | 646,821 | 307 |
| suburban-C08 | offered | 10,727 | 1,858 | 2,167 | 164,911 | 330 |
| suburban-C09 | offered | 4,983 | 530 | 715 | 118,994 | 13 |
| suburban-C10 | offered | 7,792 | 1,363 | 1,433 | 187,590 | 18 |
| suburban-C11 | offered | 3,601 | 485 | 777 | 168,633 | 12 |
| suburban-C12 | offered | 3,598 | 426 | 713 | 193,764 | 14 |
| suburban-C13 | offered | 3,425 | 419 | 801 | 280,556 | 14 |
| suburban-C14 | not offered | | | | | |
| suburban-C15 | offered | 10,537 | 1,326 | 1,635 | 351,929 | 316 |
| suburban-C16 | offered | 11,421 | 1,573 | 1,745 | 263,165 | 291 |
| suburban-C17 | offered | 3,515 | 457 | 750 | 85,476 | 8 |
| suburban-C18 | offered | 4,129 | 736 | 1,001 | 149,096 | 6 |
| suburban-C19 | offered | 2,716 | 713 | 1,096 | 21,732 | 3 |
| suburban-C20 | offered | 4,049 | 457 | 866 | 126,878 | 6 |
