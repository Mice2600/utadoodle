/*
 * Singer portraits, drawn by hand as SVG for this app (fan art, not official artwork).
 * Each one has a mouth made of two parts: .m-closed and .m-open. CSS reads --m (0..1) on the
 * <svg> to open the mouth while that voice is singing.
 */
var UTA_ART = (function () {
  var SKIN = '#FFE6D8', SKIN_SH = '#F6C9B8', LIP = '#B5524A';

  function face(eyeDark, eyeMid, eyeDeep) {
    return '' +
      '<path d="M51 100C51 132 74 152 100 152C126 152 149 132 149 100C149 72 126 58 100 58C74 58 51 72 51 100Z" fill="' + SKIN + '"/>' +
      '<ellipse cx="100" cy="150" rx="20" ry="3" fill="' + SKIN_SH + '" opacity=".5"/>' +
      eye(79, eyeDark, eyeMid, eyeDeep) + eye(121, eyeDark, eyeMid, eyeDeep) +
      '<ellipse cx="65" cy="129" rx="8" ry="4.5" fill="#FF8FA3" opacity=".5"/>' +
      '<ellipse cx="135" cy="129" rx="8" ry="4.5" fill="#FF8FA3" opacity=".5"/>' +
      mouth(100, 135, LIP);
  }

  function eye(cx, dark, mid, deep) {
    return '' +
      '<ellipse cx="' + cx + '" cy="112" rx="10.5" ry="13.5" fill="' + dark + '"/>' +
      '<ellipse cx="' + cx + '" cy="113.5" rx="8.5" ry="11" fill="' + mid + '"/>' +
      '<ellipse cx="' + cx + '" cy="115" rx="4.6" ry="6.6" fill="' + deep + '"/>' +
      '<circle cx="' + (cx - 3.4) + '" cy="106.5" r="3.4" fill="#fff"/>' +
      '<circle cx="' + (cx + 3.6) + '" cy="118.5" r="1.6" fill="#fff" opacity=".9"/>' +
      '<path d="M' + (cx - 12) + ' 104Q' + cx + ' 93 ' + (cx + 12) + ' 104" fill="none" stroke="' + dark + '" stroke-width="3.2" stroke-linecap="round"/>';
  }

  function mouth(cx, cy, col) {
    return '<g class="mouth">' +
      '<path class="m-closed" d="M' + (cx - 6) + ' ' + (cy - 2) + 'Q' + cx + ' ' + (cy + 4) + ' ' + (cx + 6) + ' ' + (cy - 2) + '" fill="none" stroke="' + col + '" stroke-width="2.2" stroke-linecap="round"/>' +
      '<g class="m-open"><ellipse cx="' + cx + '" cy="' + cy + '" rx="7" ry="7.5" fill="' + col + '"/>' +
      '<ellipse cx="' + cx + '" cy="' + (cy + 3.6) + '" rx="4.2" ry="3" fill="#FF9AA2"/></g></g>';
  }

  function svg(inner) {
    return '<svg class="ava" viewBox="0 0 200 200" aria-hidden="true">' + inner + '</svg>';
  }

  function mirror(s) { return s + '<g transform="translate(200 0) scale(-1 1)">' + s + '</g>'; }

  // ---------- Miku: teal twin tails, square hair ties, headset
  var mikuTail =
    '<path d="M48 50C10 58 -4 128 12 196C22 201 38 200 46 194C34 150 40 104 62 76Z" fill="#39D5C9"/>' +
    '<path d="M36 70C18 100 14 150 22 192" fill="none" stroke="#8FF0E7" stroke-width="5" stroke-linecap="round" opacity=".55"/>' +
    '<path d="M46 194C34 150 40 104 62 76" fill="none" stroke="#1FA59B" stroke-width="3" stroke-linecap="round" opacity=".7"/>';
  var mikuTie =
    '<g transform="rotate(-30 44 54)"><rect x="29" y="45" width="30" height="17" rx="3" fill="#23232E"/>' +
    '<rect x="29" y="51.5" width="30" height="4" fill="#FF4FA0"/></g>';
  var miku = svg(
    mirror(mikuTail) +
    '<ellipse cx="100" cy="98" rx="58" ry="56" fill="#2FC4B9"/>' +
    '<rect x="91" y="144" width="18" height="20" fill="' + SKIN_SH + '"/>' +
    '<path d="M54 200C56 172 76 160 100 160C124 160 144 172 146 200Z" fill="#C9CED8"/>' +
    '<path d="M82 161L100 176L118 161L112 158L100 164L88 158Z" fill="#3A4252"/>' +
    '<path d="M100 168L93 178L100 200L107 178Z" fill="#39D5C9" stroke="#1FA59B" stroke-width="1.5" stroke-linejoin="round"/>' +
    face('#17595F', '#2CC6BC', '#0E4A50') +
    '<path d="M44 106C38 62 68 42 100 42C132 42 162 62 156 106C153 94 149 87 143 82C141 97 136 105 129 111C130 98 126 88 120 80C116 95 108 105 97 111C100 97 96 87 90 80C84 95 77 105 68 111C70 98 66 88 60 82C53 88 48 95 44 106Z" fill="#39D5C9"/>' +
    '<path d="M70 56C84 48 110 46 128 54" fill="none" stroke="#A9F6EE" stroke-width="5" stroke-linecap="round" opacity=".6"/>' +
    mirror('<path d="M45 98C40 122 43 142 50 156C55 142 57 122 58 100Z" fill="#39D5C9"/>') +
    mirror(mikuTie) +
    '<circle cx="47" cy="113" r="9.5" fill="#23232E"/><circle cx="47" cy="113" r="5" fill="none" stroke="#FF4FA0" stroke-width="2.5"/>' +
    '<path d="M48 122C52 136 62 143 74 144" fill="none" stroke="#23232E" stroke-width="2.6" stroke-linecap="round"/>' +
    '<circle cx="76" cy="144" r="3.2" fill="#FF4FA0"/>'
  );

  // ---------- Teto: red twin drills
  function drill() {
    var rings = [[30, 176, 7, 6], [30, 165, 12, 8], [31, 151, 16, 10], [32, 135, 20, 11.5], [33, 118, 23, 12.5], [34, 100, 25, 13.5]];
    var s = '<g transform="rotate(9 40 90)">';
    for (var i = 0; i < rings.length; i++) {
      var r = rings[i];
      s += '<ellipse cx="' + r[0] + '" cy="' + r[1] + '" rx="' + r[2] + '" ry="' + r[3] + '" fill="#E5475F" stroke="#AE2A47" stroke-width="2.4"/>' +
        '<path d="M' + (r[0] - r[2] * 0.6) + ' ' + (r[1] - r[3] * 0.35) + 'Q' + r[0] + ' ' + (r[1] - r[3] * 0.95) + ' ' + (r[0] + r[2] * 0.5) + ' ' + (r[1] - r[3] * 0.45) + '" fill="none" stroke="#FF8FA0" stroke-width="2.4" stroke-linecap="round" opacity=".75"/>';
    }
    return s + '</g>';
  }
  var teto = svg(
    mirror(drill()) +
    '<ellipse cx="100" cy="98" rx="57" ry="55" fill="#D63D57"/>' +
    '<rect x="91" y="144" width="18" height="20" fill="' + SKIN_SH + '"/>' +
    '<path d="M54 200C56 172 76 160 100 160C124 160 144 172 146 200Z" fill="#4D4D5C"/>' +
    '<path d="M84 160L100 182L116 160" fill="none" stroke="#FF6F91" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>' +
    '<path d="M100 182V200" stroke="#FF6F91" stroke-width="3"/>' +
    '<circle cx="100" cy="190" r="2.6" fill="#FFD166"/>' +
    face('#7A1630', '#E8436B', '#5E0F25') +
    '<path d="M44 106C38 60 70 42 100 42C130 42 162 60 156 106C151 97 146 91 140 86C136 101 126 109 113 111C118 100 116 90 110 84C104 97 96 105 83 109C86 98 82 90 76 84C70 97 58 104 44 106Z" fill="#E5475F"/>' +
    '<path d="M68 57C84 48 112 46 130 55" fill="none" stroke="#FF9FAE" stroke-width="5" stroke-linecap="round" opacity=".6"/>' +
    mirror('<path d="M45 98C41 118 44 134 51 146C55 134 57 118 58 100Z" fill="#E5475F"/>')
  );

  // ---------- Kitty
  var neko = svg(
    mirror('<path d="M52 84L46 34L88 60Z" fill="#FFC145"/><path d="M57 74L54 46L78 62Z" fill="#FF9FB0"/>') +
    '<path d="M62 200C64 176 80 166 100 166C120 166 136 176 138 200Z" fill="#FFB02E"/>' +
    '<ellipse cx="100" cy="110" rx="56" ry="50" fill="#FFC145"/>' +
    '<path d="M100 62V78M88 64L90 78M112 64L110 78" stroke="#E08A12" stroke-width="5" stroke-linecap="round"/>' +
    '<ellipse cx="100" cy="132" rx="24" ry="17" fill="#FFF4DC"/>' +
    '<ellipse cx="78" cy="108" rx="7" ry="9.5" fill="#3B2A1A"/><ellipse cx="122" cy="108" rx="7" ry="9.5" fill="#3B2A1A"/>' +
    '<circle cx="75.5" cy="104" r="2.8" fill="#fff"/><circle cx="119.500" cy="104" r="2.8" fill="#fff"/>' +
    '<ellipse cx="60" cy="126" rx="8" ry="4.5" fill="#FF8FA3" opacity=".55"/><ellipse cx="140" cy="126" rx="8" ry="4.5" fill="#FF8FA3" opacity=".55"/>' +
    '<path d="M95 121H105L100 127Z" fill="#FF7A90"/>' +
    '<g class="mouth"><path class="m-closed" d="M90 131Q95 138 100 131Q105 138 110 131" fill="none" stroke="#8A5A2B" stroke-width="2.2" stroke-linecap="round"/>' +
    '<g class="m-open"><ellipse cx="100" cy="137" rx="7" ry="7.500" fill="#8A3B3B"/><ellipse cx="100" cy="140.500" rx="4.2" ry="3" fill="#FF9AA2"/></g></g>' +
    mirror('<path d="M70 130L44 124M70 136L46 140" stroke="#8A5A2B" stroke-width="1.8" stroke-linecap="round" opacity=".7"/>')
  );

  // ---------- Robo
  var robo = svg(
    '<path d="M100 60V38" stroke="#8FA3B3" stroke-width="5" stroke-linecap="round"/><circle cx="100" cy="32" r="8" fill="#A6F04B"/>' +
    '<circle cx="97.500" cy="29.500" r="2.5" fill="#fff" opacity=".8"/>' +
    '<rect x="68" y="162" width="64" height="38" rx="10" fill="#B9C7D2"/><rect x="84" y="174" width="32" height="14" rx="4" fill="#1B2330"/>' +
    '<circle cx="92" cy="181" r="3" fill="#A6F04B"/><circle cx="108" cy="181" r="3" fill="#FF6F91"/>' +
    mirror('<rect x="34" y="92" width="14" height="30" rx="5" fill="#8FA3B3"/>') +
    '<rect x="44" y="58" width="112" height="100" rx="24" fill="#DDE7EE"/>' +
    '<rect x="44" y="58" width="112" height="100" rx="24" fill="none" stroke="#8FA3B3" stroke-width="3"/>' +
    '<rect x="58" y="76" width="84" height="44" rx="14" fill="#1B2330"/>' +
    '<rect x="70" y="88" width="16" height="20" rx="5" fill="#A6F04B"/><rect x="114" y="88" width="16" height="20" rx="5" fill="#A6F04B"/>' +
    '<rect x="73" y="91" width="5" height="6" rx="2" fill="#fff" opacity=".85"/><rect x="117" y="91" width="5" height="6" rx="2" fill="#fff" opacity=".85"/>' +
    '<g class="mouth"><rect class="m-closed" x="82" y="136" width="36" height="4" rx="2" fill="#5B6B79"/>' +
    '<g class="m-open"><rect x="82" y="129" width="36" height="18" rx="5" fill="#1B2330"/>' +
    '<path d="M90 132V144M100 132V144M110 132V144" stroke="#A6F04B" stroke-width="3" stroke-linecap="round"/></g></g>'
  );

  // ---------- Kuma (bear)
  var kuma = svg(
    mirror('<circle cx="58" cy="66" r="20" fill="#8576F0"/><circle cx="58" cy="66" r="10" fill="#C9C1FF"/>') +
    '<path d="M58 200C60 176 78 166 100 166C122 166 140 176 142 200Z" fill="#8576F0"/>' +
    '<ellipse cx="100" cy="110" rx="56" ry="52" fill="#9B8CFF"/>' +
    '<ellipse cx="100" cy="130" rx="25" ry="19" fill="#E2DDFF"/>' +
    '<ellipse cx="78" cy="104" rx="6" ry="8" fill="#2A2350"/><ellipse cx="122" cy="104" rx="6" ry="8" fill="#2A2350"/>' +
    '<circle cx="76" cy="100.500" r="2.300" fill="#fff"/><circle cx="120" cy="100.500" r="2.300" fill="#fff"/>' +
    '<path d="M68 90Q78 85 86 90M114 90Q122 85 132 90" fill="none" stroke="#5B4FC0" stroke-width="3" stroke-linecap="round"/>' +
    '<ellipse cx="62" cy="124" rx="8" ry="4.500" fill="#FF8FC0" opacity=".5"/><ellipse cx="138" cy="124" rx="8" ry="4.500" fill="#FF8FC0" opacity=".5"/>' +
    '<ellipse cx="100" cy="120" rx="7" ry="5" fill="#2A2350"/>' +
    '<g class="mouth"><path class="m-closed" d="M100 125V131M92 132Q100 138 108 132" fill="none" stroke="#2A2350" stroke-width="2.2" stroke-linecap="round"/>' +
    '<g class="m-open"><ellipse cx="100" cy="137" rx="7.500" ry="8" fill="#6A2D4F"/><ellipse cx="100" cy="141" rx="4.500" ry="3" fill="#FF9AA2"/></g></g>'
  );

  // ---------- Air (ghost)
  var air = svg(
    '<path d="M48 192C42 120 48 48 100 44C152 48 158 120 152 192C144 180 135 180 126 192C118 180 109 180 100 192C91 180 82 180 74 192C65 180 56 180 48 192Z" fill="#F4F2FF" stroke="#BDB6F2" stroke-width="3" stroke-linejoin="round"/>' +
    '<path d="M64 84C68 66 82 56 98 54" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>' +
    mirror('<path d="M49 128C36 126 30 134 34 144C42 142 48 140 50 136Z" fill="#F4F2FF" stroke="#BDB6F2" stroke-width="3" stroke-linejoin="round"/>') +
    '<ellipse cx="80" cy="104" rx="6.500" ry="9" fill="#3A3566"/><ellipse cx="120" cy="104" rx="6.500" ry="9" fill="#3A3566"/>' +
    '<circle cx="78" cy="100" r="2.500" fill="#fff"/><circle cx="118" cy="100" r="2.500" fill="#fff"/>' +
    '<ellipse cx="64" cy="122" rx="8" ry="4.500" fill="#B9A8FF" opacity=".6"/><ellipse cx="136" cy="122" rx="8" ry="4.500" fill="#B9A8FF" opacity=".6"/>' +
    '<g class="mouth"><ellipse class="m-closed" cx="100" cy="128" rx="4" ry="3" fill="#3A3566"/>' +
    '<g class="m-open"><ellipse cx="100" cy="130" rx="7" ry="9" fill="#3A3566"/></g></g>'
  );

  return { miku: miku, teto: teto, neko: neko, robo: robo, kuma: kuma, air: air };
})();
