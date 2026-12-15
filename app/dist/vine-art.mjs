const SCENE_VIEW = '0 0 768 1024';
const COMPACT_VIEW = '251 51 517 899';
const SUPPORT = 'M660 825 C653 685 704 587 731 470 C770 310 771 197 682 145 C639 118 592 113 537 124';
const FLOWER_COLORS = [
  ['#fff5d8', '#e4be84', '#a96f3c'],
  ['#ffe3bd', '#e8a070', '#a65c44'],
  ['#f9dfd7', '#d8918f', '#985d64'],
];
const MOTIONS = new Set(['grow', 'leaf', 'sway', 'first-bloom', 'full-bloom']);

// Each row gives the next stem section and its leaf attachment points.
// Leaves point up at 0 degrees. A fifth value selects the younger palette.
const GROWTH = [
  { stem: 'M579 875 C588 850 583 823 604 803', at: [604, 803],
    leaves: [[603, 805, -62, 55, 1]] },
  { stem: 'M604 803 C621 785 645 799 661 784', at: [661, 784],
    leaves: [[657, 788, 69, 69, 1], [630, 793, -53, 38, 2]] },
  { stem: 'M661 784 C678 774 699 766 692 747', at: [692, 747],
    shoots: ['M676 769 C690 752 712 768 709 778 C706 789 693 782 700 775'],
    leaves: [[693, 750, -58, 65, 0]] },
  { stem: 'M692 747 C688 731 662 729 653 710', at: [653, 710], rear: true,
    leaves: [[655, 713, 28, 40, 2]] },
  { stem: 'M653 710 C648 699 642 683 653 673', at: [653, 673],
    leaves: [[652, 680, -91, 94, 0], [668, 724, 94, 55, 1]] },
  { stem: 'M653 673 C660 661 681 660 695 650', at: [695, 650],
    shoots: ['M650 695 C618 714 571 735 531 729 C495 724 461 746 437 775 C419 795 410 826 378 848 C358 864 337 861 324 886'],
    leaves: [[531, 729, -40, 77, 1], [493, 735, -91, 60, 2], [443, 768, -77, 79, 0], [420, 799, 36, 61, 1], [380, 845, -99, 48, 2], [344, 867, -78, 40, 1], [636, 703, -115, 75, 0]] },
  { stem: 'M695 650 C718 640 732 620 731 596', at: [731, 596],
    leaves: [[723, 625, 117, 85, 0], [712, 640, -65, 93, 1], [731, 602, 69, 45, 2]] },
  { stem: 'M731 596 C731 580 724 567 714 557', at: [714, 557],
    leaves: [[718, 562, -72, 65, 0], [733, 586, 96, 65, 2]] },
  { stem: 'M714 557 C702 545 682 536 683 514', at: [683, 514], rear: true,
    shoots: ['M696 541 C730 521 755 546 758 575'],
    leaves: [[746, 553, 104, 57, 2], [697, 538, -72, 64, 1], [755, 573, 65, 50, 0]] },
  { stem: 'M683 514 C683 499 692 485 708 477', at: [708, 477],
    shoots: ['M684 518 C651 542 614 552 578 542 C544 531 506 514 481 532 C462 547 455 567 445 581'],
    leaves: [[550, 535, -97, 66, 0], [500, 525, -119, 49, 1], [462, 554, -71, 62, 2], [623, 546, 120, 87, 0], [589, 545, -138, 64, 1]] },
  { stem: 'M708 477 C726 466 743 459 753 441', at: [753, 441],
    leaves: [[533, 529, -43, 61, 2], [742, 458, 73, 62, 0], [714, 475, -63, 76, 1]] },
  { stem: 'M753 441 C764 421 762 397 749 378', at: [749, 378],
    shoots: ['M755 409 C747 385 718 390 729 365 C738 349 758 356 752 370 C748 377 743 373 744 368'],
    leaves: [[754, 418, -82, 71, 2], [754, 438, 105, 53, 1], [746, 381, 80, 57, 0]] },
  { stem: 'M749 378 C738 361 714 352 700 339', at: [700, 339], rear: true,
    leaves: [[720, 353, -90, 62, 1], [707, 345, 47, 41, 2]] },
  { stem: 'M700 339 C691 328 686 316 691 302', at: [691, 302],
    leaves: [[690, 307, -62, 76, 0], [670, 482, -148, 57, 1], [737, 380, 69, 58, 1]] },
  { stem: 'M691 302 C699 281 731 271 734 250', at: [734, 250],
    leaves: [[701, 286, -105, 73, 2], [729, 268, 71, 66, 0], [735, 252, 25, 50, 1]] },
  { stem: 'M734 250 C738 233 730 217 720 205', at: [720, 205], rear: true,
    shoots: ['M724 213 C741 218 757 231 758 251 C758 269 742 279 747 297'],
    leaves: [[736, 239, -92, 82, 0], [755, 243, 108, 48, 2], [742, 282, 89, 55, 1]] },
  { stem: 'M720 205 C702 180 682 170 654 150', at: [654, 150],
    leaves: [[697, 177, -74, 74, 1], [680, 168, 63, 59, 2], [656, 151, -32, 50, 0], [715, 205, -120, 58, 1]] },
  { stem: 'M654 150 C634 133 616 111 588 106', at: [588, 106],
    leaves: [[641, 138, -80, 65, 0], [622, 121, 40, 45, 2], [591, 108, 25, 50, 1]] },
  { stem: 'M588 106 C563 96 537 104 514 116', at: [514, 116],
    shoots: ['M575 103 C540 124 505 104 491 91 C480 82 474 69 479 61', 'M669 158 C630 169 607 217 558 219 C510 217 473 229 450 249 C430 268 408 284 387 291 C358 301 343 296 329 303'],
    leaves: [[532, 106, -37, 46, 1], [493, 95, -28, 40, 2], [478, 66, -76, 35, 1], [553, 220, -136, 65, 0], [493, 227, -112, 50, 1], [448, 250, -62, 41, 2], [387, 290, -65, 28, 1]] },
  { stem: 'M514 116 C488 128 463 154 434 168', at: [434, 168],
    leaves: [[512, 122, 147, 63, 0], [478, 140, -76, 46, 1], [439, 166, -72, 41, 2], [448, 163, -156, 37, 1]] },
  { stem: 'M434 168 C403 183 382 162 356 170 C338 177 326 207 304 193 C293 185 299 173 309 179', at: [309, 179],
    shoots: ['M652 686 C616 697 584 716 563 749 C539 788 482 823 433 834 C413 839 386 858 373 881', 'M577 740 C530 736 497 694 467 668 C444 647 425 644 396 656', 'M557 799 C524 808 504 861 455 873 C420 881 402 918 350 913'],
    leaves: [[414, 173, 168, 53, 2], [370, 168, -44, 44, 1], [344, 181, -133, 34, 2], [613, 705, 65, 78, 0], [576, 736, -84, 88, 2], [553, 768, -126, 92, 1], [479, 819, -167, 79, 0], [453, 836, -17, 91, 1], [450, 668, -119, 69, 2], [510, 713, -66, 74, 0], [521, 835, 114, 71, 2], [470, 869, 160, 77, 0], [433, 884, -134, 73, 1], [361, 912, -139, 34, 2]] },
];
const ALTERNATE_SHOOT = [
  { stem: 'M579 875 C560 872 543 853 550 832', at: [550, 832],
    leaves: [[549, 834, -71, 54, 1]] },
  { stem: 'M550 832 C558 803 615 813 661 784', at: [661, 784],
    leaves: [[610, 806, 81, 57, 1], [654, 788, -37, 45, 2]] },
];

// The buds transform in place as their sections mature. The last row is the cascade.
const BLOOMS = [
  { from: 13, open: 14, at: [651, 520], angle: -22, size: 143, type: 'full',
    stem: 'M701 364 C662 395 659 477 651 520' },
  { from: 15, open: 17, at: [545, 213], angle: -20, size: 125, type: 'full',
    stem: 'M704 298 C662 251 586 245 545 213' },
  { from: 16, open: 18, at: [647, 359], angle: 34, size: 120, type: 'trumpet',
    stem: 'M740 290 C707 311 678 341 647 359' },
  { from: 19, open: 21, at: [360, 902], angle: -46, size: 105, type: 'cluster', delay: 660,
    stem: 'M433 829 C413 861 392 891 360 902' },
  { from: 19, open: 21, at: [384, 774], angle: -49, size: 109, type: 'cluster', delay: 800,
    stem: 'M444 770 C411 783 406 774 384 774' },
  { from: 19, open: 21, at: [589, 759], angle: 17, size: 146, type: 'full', delay: 940,
    stem: 'M623 822 C617 790 601 774 589 759' },
  { from: 19, open: 21, at: [409, 685], angle: -55, size: 126, type: 'trumpet', delay: 1080,
    stem: 'M493 753 C474 712 437 714 409 685' },
  { from: 19, open: 21, at: [459, 319], angle: -33, size: 104, type: 'cluster', delay: 1220,
    stem: 'M524 231 C510 282 487 293 459 319' },
];

const SPROUT_STEM = 'M579 875 C589 847 583 823 569 803 C557 786 549 786 541 786';
const COTYLEDONS = [[567, 801, -77, 60, 1], [567, 801, 26, 54, 2]];
const LEAF_SHAPES = [
  'M0 0 C-8-16-31-12-47-21 C-45-35-58-42-66-53 C-45-62-29-44-24-50 C-22-68-8-73-1-96 C7-77 24-64 23-49 C43-61 55-63 63-57 C48-46 48-31 38-25 C21-13 12-15 0 0Z',
  'M0 0 C-12-12-35-14-49-33 C-48-47-51-53-57-61 C-45-61-32-53-22-51 C-15-64-17-80-2-99 C5-88 16-70 31-62 C42-64 51-61 57-55 C44-44 51-25 34-18 C24-10 10-10 0 0Z',
  'M0 0 C-19-3-39-22-39-42 C-42-60-21-76 6-84 C18-71 39-66 42-46 C44-24 19-9 0 0Z',
];
const LEAF_VEINS = [
  'M0-2 Q-6-44-1-90 M-2-18 Q-20-36-57-52 M-2-32 Q18-42 54-54 M-4-42 Q-15-58-17-61 M-2-56 Q8-69 8-77 M-29-37l-7 12 M32-47l5 8',
  'M0-2 Q-3-41-2-93 M-2-20 Q-15-44-51-57 M-2-31 Q25-46 48-53 M-4-46 Q-18-54-23-61 M3-51 Q16-62 17-70 M-23-41l-12 6 M29-44l6 9',
  'M0-1 Q-5-45 5-80 M-2-17 Q-19-29-32-46 M-3-24 Q15-35 33-49 M-2-41 Q-16-48-22-57 M-1-52 Q14-59 21-62',
];

let artCount = 0;

function artDefs(id, palette) {
  const [light, shade, outer] = FLOWER_COLORS[palette];
  return `<defs>
    <linearGradient id="${id}-leaf0" x1="0" x2="1" y1="0.9" y2="0.1">
      <stop stop-color="#333e20"/><stop offset=".44" stop-color="#5a652e"/><stop offset=".7" stop-color="#788044"/><stop offset="1" stop-color="#ac9d64"/>
    </linearGradient>
    <linearGradient id="${id}-leaf1" x1="1" x2="0" y2=".8">
      <stop stop-color="#a8a569"/><stop offset=".38" stop-color="#7d8544"/><stop offset=".72" stop-color="#54602f"/><stop offset="1" stop-color="#3b4624"/>
    </linearGradient>
    <linearGradient id="${id}-leaf2" x1="0" x2="1" y1=".18" y2=".88">
      <stop stop-color="#b6ae6e"/><stop offset=".23" stop-color="#8d8d4a"/><stop offset=".63" stop-color="#606b34"/><stop offset="1" stop-color="#39482b"/>
    </linearGradient>
    <linearGradient id="${id}-metal" x1="0" y1="0" x2="1" y2=".8">
      <stop stop-color="#b09961"/><stop offset=".34" stop-color="#6c5830"/><stop offset=".56" stop-color="#aa9157"/><stop offset=".75" stop-color="#65512d"/><stop offset="1" stop-color="#312e19"/>
    </linearGradient>
    <linearGradient id="${id}-foot">
      <stop stop-color="#574b2c"/><stop offset=".23" stop-color="#807044"/><stop offset=".45" stop-color="#b09a66"/><stop offset=".73" stop-color="#5e502d"/><stop offset="1" stop-color="#2d2a17"/>
    </linearGradient>
    <radialGradient id="${id}-petal" cx=".51" cy=".2" r=".83">
      <stop stop-color="${light}"/><stop offset=".49" stop-color="${light}"/><stop offset=".84" stop-color="${shade}"/><stop offset="1" stop-color="${outer}"/>
    </radialGradient>
    <radialGradient id="${id}-center" cx=".57" cy=".43" r=".62">
      <stop stop-color="#f8da87"/><stop offset=".56" stop-color="#d0a455"/><stop offset="1" stop-color="#9a6937"/>
    </radialGradient>
    <linearGradient id="${id}-sepals" x1="0" x2="1" y1="0" y2="1">
      <stop stop-color="#a5a36d"/><stop offset=".72" stop-color="#5f6b38"/><stop offset="1" stop-color="#3b4829"/>
    </linearGradient>
    ${LEAF_SHAPES.map((shape, variant) => `<g id="${id}-l${variant}">
      <path d="${shape}" fill="url(#${id}-leaf${variant})" stroke="#4d532e" stroke-width="1.25" stroke-linejoin="round"/>
      <path d="${shape}" fill="none" stroke="#c3bb84" stroke-opacity=".27" stroke-width="1.2"/>
      <path d="${LEAF_VEINS[variant]}" fill="none" stroke="#d3c990" stroke-width="1" stroke-opacity=".61" stroke-linecap="round"/>
    </g>`).join('')}
    <path id="${id}-petal-shape" d="M-2 2 C-7-8-17-10-24-21 C-35-38-25-57-13-61 C-8-62-4-59 1-59 C8-59 13-65 19-60 C31-53 32-37 23-23 C14-10 8-8-2 2Z" fill="url(#${id}-petal)" stroke="${light}" stroke-opacity=".64" stroke-width="1.3"/>
  </defs>`;
}

function supportArt(id) {
  return `<g data-vine-layer="support">
    <path d="${SUPPORT}" fill="none" stroke="url(#${id}-metal)" stroke-width="7.5" stroke-linecap="round"/>
    <path d="M658 823 C653 687 700 588 727 470 C766 308 768 199 680 147 C633 120 593 115 538 123" fill="none" stroke="#efcf83" stroke-width="1.45" stroke-opacity=".57" stroke-linecap="round"/>
    <ellipse cx="663" cy="893" rx="33" ry="7" fill="#362f1b" opacity=".31"/>
    <path d="M651 822 Q659 827 668 822 L668 829 Q674 834 665 839 Q673 843 673 851 Q674 862 665 867 C663 878 665 882 679 885 L684 889 Q684 896 662 897 Q638 896 638 889 L641 885 C654 881 656 873 656 867 Q645 862 648 850 Q649 842 655 839 Q644 835 651 830Z" fill="url(#${id}-foot)" stroke="#514526" stroke-width="1.5"/>
    <path d="M651 831 Q658 834 669 831 M650 850 Q647 858 655 861 M654 868 Q660 870 666 867 M643 887 Q660 891 679 885" fill="none" stroke="#e0bf76" stroke-opacity=".48" stroke-width="1.5"/>
  </g>`;
}

function stemArt(path, width, { animate = false, tip = false, shoot = false } = {}) {
  const kind = shoot ? ' vine-art__stroke--shoot' : tip ? ' vine-art__stroke--tip' : '';
  return `<g class="vine-art__stem${animate ? ' vine-art__stem--grow' : ''}">
    <path d="${path}" pathLength="100" class="vine-art__stroke${kind}" stroke-width="${width}"/>
    <path d="${path}" pathLength="100" class="vine-art__stroke vine-art__stroke--light" stroke-width="${(width * .3).toFixed(2)}"/>
  </g>`;
}

function placedArt(x, y, angle, scale, details, animation = '', delay = 0, attributes = '') {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})"${attributes}>${
    animation
      ? `<svg width="1" height="1" overflow="visible"><g class="vine-art__${animation}" style="--vine-delay:${delay}ms">${details}</g></svg>`
      : details
  }</g>`;
}

function leafArt(id, [x, y, angle, size, variant], animation, delay, attributes) {
  return placedArt(x, y, angle, size / 100, `<use href="#${id}-l${variant}"/>`, animation, delay, attributes);
}

function budArt(id) {
  return `<path d="M0 0 Q-6-6-9-13 Q-24-29-15-46 Q-11-55-1-65 Q2-55 13-49 Q24-31 10-13 Q7-5 0 0Z" fill="url(#${id}-petal)" stroke="#b48b59" stroke-width="1.3"/>
    <path d="M0 0 Q-10-3-13-18 Q-10-20-9-27 Q-4-16-1-15 Q3-19 9-28 Q14-16 8-8Z" fill="url(#${id}-sepals)"/>
    <path d="M-6-19 Q-11-29-5-50 M4-19 Q12-30 4-49" fill="none" stroke="#f8e1ae" stroke-width="1.25" stroke-opacity=".74"/>`;
}

function trumpetArt(id) {
  return `<path d="M-5-3 C-11-12-8-26-21-38 C-32-45-41-47-53-47 Q-60-49-57-56 Q-62-59-56-65 Q-54-72-45-70 Q-42-78-30-76 Q-25-82-15-76 Q-10-84 0-77 Q12-84 18-75 Q31-81 38-71 Q51-74 55-65 Q64-60 55-52 Q35-47 20-31 Q7-14 3-2Z" fill="url(#${id}-petal)" stroke="#efd6a4" stroke-width="1.2"/>
    <path d="M-3-5 Q-11-28-44-59 M-1-5 Q-10-41-30-69 M1-6 Q4-38 0-72 M3-8 Q14-45 29-65 M5-11 Q22-43 47-61" fill="none" stroke="#f9e3b6" stroke-width="1.3" opacity=".71"/>
    <path d="M-6 0 Q-16-8-14-22 Q-8-18-4-12 Q2-15 11-27 Q10-8-1 0Z" fill="url(#${id}-sepals)"/>`;
}

function roundFlower(id, palette, count = 7) {
  const petals = Array.from({ length: count }, (_, index) => {
    const rotation = (index * 360 / count + (index % 2 ? 6 : -8)).toFixed(1);
    const scale = index % 3 === 0 ? '.87 1' : '1 .89';
    return `<use href="#${id}-petal-shape" transform="rotate(${rotation}) scale(${scale})"/>`;
  }).join('');
  const seeds = Array.from({ length: 19 }, (_, index) => {
    const angle = index * 2.4;
    const spread = Math.sqrt(index) * 3.25;
    return `<circle cx="${(Math.cos(angle) * spread).toFixed(1)}" cy="${(Math.sin(angle) * spread).toFixed(1)}" r="${index % 3 === 0 ? '1.6' : '1.2'}" fill="${index % 2 ? '#f5cc78' : '#97612f'}"/>`;
  }).join('');

  return `<path d="M0 0 Q-8-18-5-30 Q8-26 11-15 Q17-25 25-32 Q27-22 20-10Z" fill="url(#${id}-sepals)"/>
    <g transform="translate(0 -44) scale(1 .81)" opacity="${palette === 0 ? 1 : .98}">
      ${petals}<circle r="15" fill="url(#${id}-center)"/>${seeds}
    </g>`;
}

function flowerArt(id, bloom, palette, step, kind) {
  const [x, y] = bloom.at;
  const open = step >= bloom.open;
  const halfOpen = !open && step === 20;
  const delay = bloom.delay ?? (step === 14 ? 465 : 460);
  const animating = step === bloom.open && kind;
  let shape;
  if (halfOpen) {
    shape = `<g transform="scale(.58 .94)">${trumpetArt(id)}</g>`;
  } else if (!open) {
    shape = budArt(id);
  } else if (bloom.type === 'cluster') {
    shape = [[-18, -28, -29, .47], [19, -46, 22, .39], [8, 0, -17, .41]]
      .map(([dx, dy, angle, scale]) => `<g transform="translate(${dx} ${dy}) rotate(${angle}) scale(${scale})">${roundFlower(id, palette, 5)}</g>`).join('');
  } else {
    shape = bloom.type === 'trumpet' ? trumpetArt(id) : roundFlower(id, palette);
  }
  const compactScale = open ? 1 : .57;
  const closed = animating
    ? placedArt(x, y, bloom.angle, bloom.size / 100 * .57, budArt(id), 'bud-exit', delay)
    : '';

  return closed + placedArt(x, y, bloom.angle, bloom.size / 100 * compactScale, shape,
    animating ? 'bloom' : '', delay, ` data-vine-flower="${open ? bloom.type : halfOpen ? 'half-open' : 'bud'}"`);
}

function branchTransform(branch) {
  // Alternate which side of the main support the new shoot occupies.
  return branch % 2 === 0
    ? 'translate(579 875) matrix(.88 0 -.16 1.03 0 0) translate(-579 -875)'
    : '';
}

function artworkBranch(id, branch, step, days, motion) {
  const palette = (branch - 1) % FLOWER_COLORS.length;
  const rear = [];
  const front = [];
  const leaves = [];
  const flowers = [];
  const extras = [];
  const kind = motion?.kind;
  const newGrowth = kind === 'grow' || kind === 'first-bloom' || kind === 'full-bloom';
  const extraLeaves = Math.max(0, Math.min(2, Number(motion?.extraLeaf ?? days[step - 1]?.extraLeaves) || 0));

  for (const [index, original] of GROWTH.slice(0, step).entries()) {
    const section = branch % 2 === 0 ? ALTERNATE_SHOOT[index] ?? original : original;
    const number = index + 1;
    const tip = number === step;
    const animate = tip && newGrowth;
    const stems = section.rear ? rear : front;
    const width = Math.max(2.4, 9.2 - index * .29);
    stems.push(stemArt(section.stem, width, { animate, tip }));

    for (const shoot of section.shoots ?? []) {
      front.push(stemArt(shoot, tip ? 3.5 : 4.1, { animate, shoot: true }));
    }

    for (const [leafIndex, leaf] of section.leaves.entries()) {
      leaves.push(leafArt(id, leaf, animate ? 'leaf-open' : '', 400 + Math.min(leafIndex, 4) * 65,
        ` data-vine-section="${number}"`));
    }

    const count = Math.max(0, Math.min(2, Number(days[index]?.extraLeaves) || 0));
    for (let extra = 1; extra <= count; extra += 1) {
      const [x, y] = section.at;
      const toRight = (number + extra) % 2 === 1;
      const dx = toRight ? 15 : -15;
      const extraAnimation = tip && extra === extraLeaves
        ? (kind === 'leaf' ? 'extra-open' : kind === 'sway' ? 'sway' : '')
        : '';
      front.push(stemArt(`M${x} ${y} q${dx} 9 ${dx * 2} 7`, 2.4, { shoot: true }));
      extras.push(leafArt(id, [x + dx * 2, y + 7, toRight ? 80 : -86, 45 + extra * 5, (number + extra) % 3],
        extraAnimation, 0, ` data-vine-section="${number}" data-vine-extra="${extra}"`));
    }
  }

  for (const bloom of BLOOMS.filter((item) => item.from <= step)) {
    front.push(stemArt(bloom.stem, 3.1, { shoot: true, animate: newGrowth && bloom.from === step }));
    flowers.push(flowerArt(id, bloom, palette, step, newGrowth));
  }

  return { rear: rear.join(''), front: front.join(''), leaves: leaves.join(''), flowers: flowers.join(''), extras: extras.join('') };
}

function layered(branches, layer) {
  return branches.map(({ branch, previous, painted, art }) =>
    `<g class="vine-art__branch${previous ? ' vine-art__branch--previous' : ''}${painted && layer !== 'extras' ? ' vine-art__branch--painted' : ''}" data-vine-branch="${branch}" transform="${branchTransform(branch)}">${art[layer]}</g>`
  ).join('');
}

const TEXTURE_START = { 14: 590, 15: 546, 16: 478, 17: 400, 18: 327, 19: 243, 20: 161 };
const PAINTED_FLOWERS = [
  [17, 486, 216, 76, 62], [21, 421, 318, 61, 58], [18, 646, 357, 62, 60],
  [21, 321, 656, 61, 53], [21, 576, 736, 80, 57], [21, 286, 771, 58, 60], [21, 344, 893, 58, 65],
];

function paintedBranch(id, stage, motion, previous) {
  if(stage<14)return '';
  const edge=TEXTURE_START[stage]??0;
  // The painterly surface follows the same growth map as the drawn stems. Future flower heads stay covered.
  const mask=stage===21?'':`<defs><linearGradient id="${id}-texture-edge" x1="0" x2="0" y1="${edge}" y2="${edge+100}" gradientUnits="userSpaceOnUse"><stop stop-color="black"/><stop offset="1" stop-color="white"/></linearGradient>
    <mask id="${id}-texture" maskUnits="userSpaceOnUse" x="0" y="0" width="768" height="1024" style="mask-type:luminance">
      <rect width="768" height="1024" fill="url(#${id}-texture-edge)"/>
      ${PAINTED_FLOWERS.filter(([from])=>from>stage).map(([,x,y,rx,ry])=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="black"/>`).join('')}
    </mask></defs>`;
  const maskAttribute=mask?` mask="url(#${id}-texture)"`:'';
  return mask+`<image href="./img/vine-garden-plant.webp" x="0" y="64" width="768" height="880" preserveAspectRatio="none" class="vine-art__texture${previous?' vine-art__texture--previous':''}${motion?.kind==='full-bloom'?' vine-art__texture--bloom':''}"${maskAttribute}/>`;
}

function olderBranchSilhouette() {
  return `<g class="vine-art__older">
    <path d="M580 875 C552 835 509 846 485 813 M580 875 C596 848 628 827 654 833 M574 874 C559 849 549 828 553 808" fill="none" stroke="#495237" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M493 824 Q467 822 468 794 Q495 794 493 824 M551 832 Q528 825 539 801 Q557 811 551 832 M626 834 Q628 813 659 807 Q659 826 626 834 M532 849 Q509 862 489 850 Q507 831 532 849 M605 850 Q611 834 629 837 Q629 852 605 850" fill="#4d5539"/>
  </g>`;
}

/** Render a decorative SVG in the approved portrait scene's coordinate space. */
export function vineArt(progress, { compact = false, motion = null } = {}) {
  const branch = Math.max(1, Math.trunc(Number(progress?.branch) || 1));
  const step = Math.max(0, Math.min(21, Math.trunc(Number(progress?.stage) || 0)));
  if(motion)motion={...motion,step:motion.stage,kind:motion.mode==='growth'?(motion.milestone==='full-bloom'?'full-bloom':motion.milestone==='first-flower'?'first-bloom':'grow'):motion.mode};
  const days = Array.isArray(progress?.days) ? progress.days : [];
  const previousDays = Array.isArray(progress?.previousDays) ? progress.previousDays : days.slice(-step - 21, -step || undefined);
  const activeMotion = !compact && step > 0 && MOTIONS.has(motion?.kind)
    && (motion.branch === undefined || motion.branch === branch)
    && (motion.step === undefined || motion.step === step) ? motion : null;
  const id = `vine-${++artCount}`;
  const branches = [];
  let defs = artDefs(id, (branch - 1) % FLOWER_COLORS.length);
  const supportMask=compact?'':`<defs><mask id="${id}-around-support" maskUnits="userSpaceOnUse" x="0" y="0" width="768" height="1024" style="mask-type:luminance"><rect width="768" height="1024" fill="white"/><path d="${SUPPORT}" fill="none" stroke="black" stroke-width="8" stroke-linecap="round"/></mask></defs>`;

  if (!compact && branch > 1) {
    const previousId = `${id}-prev`;
    defs += artDefs(previousId, (branch - 2) % FLOWER_COLORS.length);
    branches.push({ branch: branch - 1, previous: true, painted:branch===2, art: artworkBranch(previousId, branch - 1, 21, previousDays) });
  }
  if (step > 0) {
    branches.push({ branch, previous: false, painted:branch===1&&step===21, art: artworkBranch(id, branch, step, days.slice(-step), activeMotion) });
  }

  const sprout = branch === 1 ? stemArt(SPROUT_STEM, 7.7) : '';
  const cotyledons = branch === 1 ? COTYLEDONS.map((leaf) => leafArt(id, leaf)).join('') : '';

  return `<svg class="vine-art${compact ? ' vine-art--compact' : ''}" viewBox="${compact ? COMPACT_VIEW : SCENE_VIEW}" width="${compact ? 517 : 768}" height="${compact ? 899 : 1024}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" data-vine-step="${step}" data-vine-cycle="${branch}"${activeMotion ? ` data-vine-motion="${activeMotion.kind}"` : ''}>
    ${defs}${supportMask}
    <g data-vine-layer="rear" ${compact?'':`mask="url(#${id}-around-support)"`}>${!compact && branch > 2 ? olderBranchSilhouette() : ''}${layered(branches, 'rear')}</g>
    ${compact?supportArt(id):''}
    ${!compact&&branch===2?paintedBranch(id+'-prev',21,null,true):''}
    <g data-vine-layer="front">${sprout}${layered(branches, 'front')}</g>
    <g data-vine-layer="leaves">${cotyledons}${layered(branches, 'leaves')}</g>
    <g data-vine-layer="flowers">${layered(branches, 'flowers')}</g>
    ${branch===1?paintedBranch(id,step,activeMotion,false):''}
    <g data-vine-layer="additional">${layered(branches,'extras')}</g>
  </svg>`;
}
