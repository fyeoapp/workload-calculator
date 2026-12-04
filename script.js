// ---------------------------------------------------------------------------
// Shared helpers
//
// COURSE_DATA (from data.js) is the shared, read-only list of courses.
// Courses a student adds with the "Add course" popup are NOT written to it.
// They are kept in USER_COURSES and saved in this browser's localStorage, so
// they only appear for the person using this browser.
// ---------------------------------------------------------------------------
(function () {
  "use strict";

  var STORAGE_KEY = "workloadCalendar.userCourses.v1";

  function load() {
    try {
      var saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}");
      return saved && typeof saved === "object" ? saved : {};
    } catch (e) {
      return {};          // storage blocked or corrupted: start empty
    }
  }

  window.USER_COURSES = load();   // { winter: [course], transition: [course] }

  window.saveUserCourses = function () {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(window.USER_COURSES));
      return true;
    } catch (e) {
      return false;       // e.g. private mode: course still works this session
    }
  };

  // "2026-01-05" -> "Jan 5, 2026" (built from parts so timezones can't shift it)
  window.formatDate = function (iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!m) return "";
    return new Date(+m[1], +m[2] - 1, +m[3])
      .toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  };

  // ---- date formatting: "Feb 2, 2027 \u2013 Feb 9, 2027" ----
  // The data sheet only has month + day ("Feb. 2 - 6"), so the year is set here.
  window.TERM_YEAR = 2027;                       // change this to roll the calendar to a new year
  var MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function monthIndex(name) { return MONTH_ABBR.map(function (m) { return m.toLowerCase(); }).indexOf(String(name).slice(0, 3).toLowerCase()); }

  window.formatDateRange = function (from, to) {
    function one(d) { return MONTH_ABBR[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear(); }
    return one(from) + " \u2013 " + one(to);
  };

  // "Jan. 5 - 9" / "Mar. 30 - Apr. 3" / "April 13 - 25" -> "Jan 5, 2027 \u2013 Jan 9, 2027".
  // Labels that already carry a year, or that can't be read, are returned unchanged.
  window.formatWeekRange = function (label) {
    label = String(label || "").trim();
    if (!label || /\d{4}/.test(label)) return label;
    var m = /^([A-Za-z]+)\.?\s+(\d{1,2})\s*[-\u2013]\s*(?:([A-Za-z]+)\.?\s+)?(\d{1,2})$/.exec(label);
    if (!m) return label;
    var m1 = monthIndex(m[1]);
    var m2 = m[3] ? monthIndex(m[3]) : m1;
    if (m1 === -1 || m2 === -1) return label;
    var y = window.TERM_YEAR;
    return window.formatDateRange(new Date(y, m1, +m[2]), new Date(y, m2, +m[4]));
  };

  // Week number -> date range (e.g. 3 -> "Jan 19, 2027 \u2013 Jan 23, 2027"), taken from the shared course
  // data so a student's own assessments always line up with the built-in calendar.
  var weekLabels = null;
  window.weekDateLabel = function (week) {
    if (!weekLabels) {
      var counts = {};
      var data = window.COURSE_DATA || {};
      Object.keys(data).forEach(function (category) {
        (data[category] || []).forEach(function (course) {
          (course.workload || []).forEach(function (entry) {
            if (!entry.week || !entry.date) return;
            var byLabel = counts[entry.week] = counts[entry.week] || {};
            byLabel[entry.date] = (byLabel[entry.date] || 0) + 1;
          });
        });
      });
      weekLabels = {};
      Object.keys(counts).forEach(function (w) {
        var best = "";
        Object.keys(counts[w]).forEach(function (label) {
          if (!best || counts[w][label] > counts[w][best]) best = label;
        });
        weekLabels[w] = window.formatWeekRange(best);
      });
    }
    return weekLabels[week] || "";
  };

  // Builds one course tile (checkbox + label) and inserts it before the Add tile
  window.addCourseTile = function (category, course, id, options) {
    options = options || {};
    var toggle = document.getElementById("add-" + category);
    var grid = toggle.closest(".course-grid");

    var checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = id;
    checkbox.name = category;
    checkbox.value = course.code;
    checkbox.checked = !!options.checked;

    var label = document.createElement("label");
    label.htmlFor = id;
    label.className = "course-tile";

    var code = document.createElement("span");
    code.className = "code";
    code.textContent = course.code;

    var name = document.createElement("span");
    name.className = "name";
    name.textContent = course.name || "";

    label.appendChild(code);
    label.appendChild(name);

    // Courses the student added themselves can be removed again
    if (options.removable) {
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "tile-remove";
      remove.setAttribute("aria-label", "Remove " + course.code);
      remove.textContent = "\u00D7";
      remove.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (!window.confirm("Remove " + course.code + " from your courses?")) return;
        var list = window.USER_COURSES[category] || [];
        var idx = list.indexOf(course);
        if (idx !== -1) list.splice(idx, 1);
        window.saveUserCourses();
        checkbox.remove();
        label.remove();
        document.dispatchEvent(new Event("selectionchange-courses"));
      });
      label.appendChild(remove);
    }

    // Courses the student added themselves get their own heading so they
    // aren't mistaken for part of a semester list
    if (options.removable && !grid.querySelector(".semester-heading.added")) {
      var added = document.createElement("h3");
      added.className = "semester-heading added";
      added.textContent = "Added courses";
      grid.insertBefore(added, toggle);
    }

    grid.insertBefore(checkbox, toggle);
    grid.insertBefore(label, toggle);
  };

  // Adds a heading (e.g. "Semester 1") before the Add tile
  window.addSemesterHeading = function (category, text) {
    var toggle = document.getElementById("add-" + category);
    var grid = toggle.closest(".course-grid");
    var h = document.createElement("h3");
    h.className = "semester-heading";
    h.textContent = text;
    grid.insertBefore(h, toggle);
  };

  // -------------------------------------------------------------------------
  // Evaluation-breakdown editor (used in the Add-course popup and on the
  // evaluation card). Weighted rows (name + %) plus a free-text note.
  //   initial: { rows: [{ name, weight }], notes: "" }  (optional)
  //   returns: { node, read(), reset(initial) }
  // read() returns { rows, notes } or null when a row is invalid.
  // -------------------------------------------------------------------------
  window.buildEvalEditor = function (initial, opts) {
    opts = opts || {};
    var node = document.createElement("div");
    node.className = "eval-editor";

    var rowsBox = document.createElement("div");
    rowsBox.className = "eval-rows";

    var addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "btn btn-add-eval";
    addBtn.textContent = opts.addLabel || "+ Add component";

    var total = document.createElement("p");
    total.className = "eval-total";
    total.setAttribute("aria-live", "polite");

    var notesLabel = document.createElement("label");
    notesLabel.className = "eval-notes-label";
    notesLabel.textContent = "Notes (optional)";
    var notes = document.createElement("textarea");
    notes.className = "eval-notes";
    notes.rows = 3;
    notes.placeholder = "e.g. Best 4 of 5 quizzes count. Final must be passed.";
    notesLabel.appendChild(notes);

    node.appendChild(rowsBox);
    node.appendChild(addBtn);
    node.appendChild(total);
    node.appendChild(notesLabel);

    function sum() {
      var t = 0;
      rowsBox.querySelectorAll(".ev-weight").forEach(function (i) {
        var v = parseFloat(i.value);
        if (v > 0) t += v;
      });
      return Math.round(t * 100) / 100;
    }

    function updateTotal() {
      if (opts.onChange) opts.onChange();
      if (opts.hideTotal) { total.textContent = ""; return; }
      var t = sum();
      var any = rowsBox.querySelector(".ev-weight") && t > 0;
      total.className = "eval-total" + (any && t !== 100 ? " off" : "");
      if (!any) { total.textContent = ""; return; }
      total.textContent = t === 100
        ? "Total: 100%"
        : "Total: " + t + "% (most courses add up to 100%, so double-check your syllabus)";
    }

    function addRow(name, weight, extra) {
      var row = document.createElement("div");
      row.className = "eval-row";
      row._extra = extra || null;       // e.g. { count } carried over from an assessment group

      var n = document.createElement("input");
      n.type = "text"; n.className = "eval-input ev-name";
      n.placeholder = "Component (e.g. Midterm)";
      n.setAttribute("aria-label", "Evaluation component name");
      n.value = name || "";

      var w = document.createElement("input");
      w.type = "number"; w.className = "eval-input ev-weight";
      w.placeholder = "%"; w.min = "0"; w.max = "100"; w.step = "any";
      w.setAttribute("aria-label", "Weight in percent");
      if (weight !== undefined && weight !== null && weight !== "") w.value = weight;

      var rm = document.createElement("button");
      rm.type = "button"; rm.className = "assess-remove";
      rm.setAttribute("aria-label", "Remove component");
      rm.textContent = "\u00D7";
      rm.addEventListener("click", function () { row.remove(); updateTotal(); });

      [n, w].forEach(function (i) {
        i.addEventListener("input", function () { n.setCustomValidity(""); w.setCustomValidity(""); updateTotal(); });
        // Enter inside the editor must not submit the page or the popup
        i.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); } });
      });

      row.appendChild(n); row.appendChild(w); row.appendChild(rm);
      rowsBox.appendChild(row);
      return row;
    }

    function reset(init) {
      rowsBox.textContent = "";
      var rows = (init && init.rows) || [];
      if (rows.length) rows.forEach(function (r) { addRow(r.name, r.weight, r.count ? { count: r.count } : null); });
      else if (!opts.startEmpty) addRow();
      notes.value = (init && init.notes) || "";
      updateTotal();
    }

    addBtn.addEventListener("click", function () {
      addRow().querySelector(".ev-name").focus();
    });

    // Returns { rows, notes } (rows may be empty) or null if a row is invalid
    function read() {
      var rows = [];
      var els = rowsBox.querySelectorAll(".eval-row");
      for (var i = 0; i < els.length; i++) {
        var n = els[i].querySelector(".ev-name");
        var w = els[i].querySelector(".ev-weight");
        var name = n.value.trim();
        if (!name && w.value === "") continue;                 // empty row: ignore
        n.setCustomValidity(""); w.setCustomValidity("");
        var weight = parseFloat(w.value);
        if (!name) { n.setCustomValidity("Enter the component name."); n.reportValidity(); return null; }
        if (!(weight >= 0 && weight <= 100)) { w.setCustomValidity("Enter a weight from 0 to 100."); w.reportValidity(); return null; }
        var item = { name: name, weight: weight };
        if (els[i]._extra) Object.keys(els[i]._extra).forEach(function (k) { item[k] = els[i]._extra[k]; });
        rows.push(item);
      }
      return { rows: rows, notes: notes.value.trim() };
    }

    reset(initial);
    return { node: node, read: read, reset: reset, sum: sum };
  };
})();


// Build the course tiles: shared courses from data.js (grouped by semester, in
// the order below), then this user's own.
(function () {
  "use strict";
  var data = window.COURSE_DATA || {};

  // Display order for the Winter list. Edit here to reorder or regroup.
  var SEMESTERS = [
    { heading: "Semester 1", codes: ["CHY 102", "MTH 140", "MTH 141", "PCS 211"] },
    { heading: "Semester 2", codes: [
      "AER 222", "BME 100", "CHE 200", "CHY 211", "CPS 125", "CPS 188",
      "CVL 207", "ELE 202", "ECN 801", "MEC 222", "MTL 200", "MTH 240", "PCS 125"
    ] }
  ];

  function key(code) { return String(code).replace(/\s+/g, "").toLowerCase(); }

  var category = "winter";
  if (document.getElementById("add-" + category)) {
    var courses = data[category] || [];
    var placed = {};
    var n = 0;

    SEMESTERS.forEach(function (sem) {
      window.addSemesterHeading(category, sem.heading);
      sem.codes.forEach(function (code) {
        var course = courses.filter(function (c) { return key(c.code) === key(code); })[0];
        if (!course) return;
        placed[key(course.code)] = true;
        n += 1;
        window.addCourseTile(category, course, category + "-" + n);
      });
    });

    // Any course in data.js that isn't in the lists above still shows up, at the end
    courses.forEach(function (course) {
      if (placed[key(course.code)]) return;
      n += 1;
      window.addCourseTile(category, course, category + "-" + n);
    });

    (window.USER_COURSES[category] || []).forEach(function (course, i) {
      window.addCourseTile(category, course, "mine-" + category + "-" + (i + 1), { removable: true });
    });
  }
})();


// Add-course popup: turns the typed code + name + assessments into a new tile.
// Each assessment can carry its weight: either its own % or, when the syllabus
// only gives a total for a whole group (e.g. "quizzes = 25%"), the group's total.
// The evaluation summary is built from those weights automatically.
(function () {
  "use strict";

  var counter = 0;
  var evalEditors = {};

  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : NaN; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function mk(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  // ----- assessment rows inside the popup -----
  function createRow(category) {
    var list = document.getElementById("assess-" + category);
    var row = mk("div", "assess-row");
    row.dataset.mode = "single";

    function field(type, cls, placeholder, label) {
      var input = document.createElement("input");
      input.type = type;
      input.className = cls;
      if (placeholder) input.placeholder = placeholder;
      input.setAttribute("aria-label", label);
      if (type === "number") { input.step = "any"; }
      return input;
    }

    // Wraps an input with a small caption above it
    function labelled(text, required, input, cls) {
      var wrap = mk("label", "a-field " + (cls || ""));
      var cap = mk("span", "a-label", text);
      if (required) {
        var star = mk("span", "req", " *");
        star.setAttribute("aria-hidden", "true");
        cap.appendChild(star);
      }
      wrap.appendChild(cap);
      wrap.appendChild(input);
      return wrap;
    }

    // Input with a "%" sign inside it
    function percent(input) {
      var box = mk("span", "a-pct");
      input.min = "0"; input.max = "100";
      box.appendChild(input);
      box.appendChild(mk("span", "a-pct-sign", "%"));
      return box;
    }

    function linkBtn(text) {
      var b = mk("button", "a-link", text);
      b.type = "button";
      return b;
    }

    // Header: "ASSESSMENT n" (numbered by CSS) + remove button
    var head = mk("div", "a-head");
    var remove = mk("button", "assess-remove", "\u00D7");
    remove.type = "button";
    remove.setAttribute("aria-label", "Remove assessment");
    remove.addEventListener("click", function () { row.remove(); refreshGroups(category); refreshSummary(category); });
    head.appendChild(remove);
    row.appendChild(head);

    // Name + week
    var nameInput = field("text", "a-name", "e.g. Quiz 1", "Assessment name (required)");
    var weekInput = field("number", "a-week", "e.g. 3", "Week number (required)");
    weekInput.min = "1"; weekInput.max = "52"; weekInput.step = "1";
    row.appendChild(labelled("Name", true, nameInput, "a-name-wrap"));
    row.appendChild(labelled("Week", true, weekInput, "a-week-wrap"));

    // Dates are shown as plain text once a week is entered (never typed)
    var dates = mk("p", "a-dates-text");
    dates.hidden = true;
    weekInput.addEventListener("input", function () {
      var w = parseInt(weekInput.value, 10);
      var label = w >= 1 ? window.weekDateLabel(w) : "";
      dates.hidden = !(w >= 1);
      dates.textContent = label ? label : "No dates available for this week";
    });
    row.appendChild(dates);

    // ----- weight -----
    var weightBox = mk("div", "a-weight");

    var single = mk("div", "a-single");
    var wInput = field("number", "a-w", "e.g. 5", "Weight of this assessment in percent");
    single.appendChild(labelled("Worth (optional)", false, percent(wInput), "a-w-wrap"));
    var toGroup = linkBtn("Part of a group? (e.g. all quizzes = 25%)");
    single.appendChild(toGroup);

    var group = mk("div", "a-group");
    group.hidden = true;
    var gName = field("text", "a-gname", "e.g. Quizzes", "Group name");
    gName.setAttribute("list", "groups-" + category);
    var gTotal = field("number", "a-gtotal", "e.g. 25", "Total weight of the whole group in percent");
    var gCount = field("number", "a-gcount", "e.g. 5", "Number of assessments in the group");
    gCount.min = "1"; gCount.step = "1";
    var gRow = mk("div", "a-group-fields");
    gRow.appendChild(labelled("Group", false, gName, "a-g-name"));
    gRow.appendChild(labelled("Group total", false, percent(gTotal), "a-g-total"));
    gRow.appendChild(labelled("How many?", false, gCount, "a-g-count"));
    group.appendChild(gRow);
    group.appendChild(mk("p", "a-hint",
      "Enter the group\u2019s total as your syllabus gives it. No need to split it up: it is counted once, however many of its assessments you add."));
    var toSingle = linkBtn("\u2190 Just this assessment");
    group.appendChild(toSingle);

    weightBox.appendChild(single);
    weightBox.appendChild(group);
    row.appendChild(weightBox);

    function setMode(mode) {
      row.dataset.mode = mode;
      single.hidden = mode !== "single";
      group.hidden = mode !== "group";
      (mode === "group" ? gName : wInput).focus();
      refreshSummary(category);
    }
    toGroup.addEventListener("click", function () { setMode("group"); });
    toSingle.addEventListener("click", function () { setMode("single"); });

    // Same group name in another row: share its total and count, so they are typed once
    function sameGroup(other) {
      var a = gName.value.trim().toLowerCase();
      return a && other !== row && other.dataset.mode === "group" &&
        other.querySelector(".a-gname").value.trim().toLowerCase() === a;
    }
    function others() {
      return Array.prototype.filter.call(list.querySelectorAll(".assess-row"), sameGroup);
    }
    gName.addEventListener("input", function () {
      refreshGroups(category);
      var match = others()[0];
      if (match) {
        gTotal.value = match.querySelector(".a-gtotal").value;
        gCount.value = match.querySelector(".a-gcount").value;
      }
    });
    [gTotal, gCount].forEach(function (inp) {
      inp.addEventListener("input", function () {
        var cls = inp === gTotal ? ".a-gtotal" : ".a-gcount";
        others().forEach(function (o) { o.querySelector(cls).value = inp.value; });
      });
    });

    // Description stays out of the way until asked for
    var descWrap = labelled("Description", false,
      field("text", "a-desc", "e.g. Chapters 1\u20133", "Assessment description"), "a-desc-wrap");
    descWrap.hidden = true;
    var addDesc = linkBtn("+ Add description");
    addDesc.addEventListener("click", function () {
      addDesc.hidden = true; descWrap.hidden = false;
      descWrap.querySelector("input").focus();
    });
    row.appendChild(addDesc);
    row.appendChild(descWrap);

    list.appendChild(row);
    return row;
  }

  // Keeps the group-name suggestions in sync with the groups already typed
  function refreshGroups(category) {
    var dl = document.getElementById("groups-" + category);
    if (!dl) {
      dl = document.createElement("datalist");
      dl.id = "groups-" + category;
      document.getElementById("assess-" + category).after(dl);
    }
    dl.textContent = "";
    var seen = {};
    document.querySelectorAll("#assess-" + category + " .a-gname").forEach(function (i) {
      var v = i.value.trim();
      if (v && !seen[v.toLowerCase()]) { seen[v.toLowerCase()] = 1; var o = document.createElement("option"); o.value = v; dl.appendChild(o); }
    });
  }

  function resetRows(category) {
    document.getElementById("assess-" + category).textContent = "";
    createRow(category);
    refreshGroups(category);
  }

  // Raw values of every non-empty row (no validation)
  function readRows(category) {
    var out = [];
    document.querySelectorAll("#assess-" + category + " .assess-row").forEach(function (row) {
      var d = {
        row: row,
        mode: row.dataset.mode,
        nameI: row.querySelector(".a-name"),
        weekI: row.querySelector(".a-week"),
        wI: row.querySelector(".a-w"),
        gI: row.querySelector(".a-gname"),
        gtI: row.querySelector(".a-gtotal"),
        gcI: row.querySelector(".a-gcount"),
        descI: row.querySelector(".a-desc")
      };
      d.item = d.nameI.value.trim();
      d.desc = d.descI.value.trim();
      d.group = d.gI.value.trim();
      var any = d.item || d.weekI.value || d.desc || d.wI.value || d.group || d.gtI.value;
      if (any) out.push(d);
    });
    return out;
  }

  // Evaluation rows built from the assessments: a single weight is listed under the
  // assessment's name; a group is listed once under the group's name with its total.
  function evalFromRows(rows) {
    var out = [], seen = {};
    rows.forEach(function (d) {
      if (d.mode === "group") {
        var t = num(d.gtI.value);
        if (!d.group || !(t >= 0 && t <= 100)) return;
        var k = d.group.toLowerCase();
        if (seen[k]) return;
        seen[k] = 1;
        var r = { name: d.group, weight: t };
        var c = parseInt(d.gcI.value, 10);
        if (c >= 2) r.count = c;
        out.push(r);
      } else {
        var w = num(d.wI.value);
        if (d.item && w >= 0 && w <= 100) out.push({ name: d.item, weight: w });
      }
    });
    return out;
  }

  // Live "Evaluation summary" inside the popup
  function refreshSummary(category) {
    var box = document.getElementById("eval-auto-" + category);
    if (!box) return;
    var auto = evalFromRows(readRows(category));
    var manual = evalEditors[category] ? evalEditors[category].sum() : 0;
    var total = auto.reduce(function (a, r) { return a + r.weight; }, 0) + manual;
    total = r2(total);

    box.textContent = "";
    if (!auto.length && !manual) {
      box.appendChild(mk("p", "eval-auto-empty", "Nothing yet. Add a weight to an assessment and it will show up here."));
      return;
    }
    if (auto.length) {
      var ul = mk("ul", "eval-auto-list");
      auto.forEach(function (r) {
        var li = mk("li");
        var label = mk("span", "", r.name);
        if (r.count) label.appendChild(mk("small", "eval-sub", r.count + " items"));
        li.appendChild(label);
        li.appendChild(mk("span", "eval-pct", r2(r.weight) + "%"));
        ul.appendChild(li);
      });
      box.appendChild(ul);
    }
    box.appendChild(mk("p", "eval-total" + (total !== 100 ? " off" : ""),
      total === 100 ? "Total: 100% \u2713"
        : "Total: " + total + "%" + (total > 0 ? " (most courses add up to 100%)" : "")));
  }

  // Returns { entries, rows } or null if a row is invalid.
  // entries match the data.js shape: { week, date, item, description }, plus
  // weight (single) or group + groupWeight (group) when given.
  function collectAssessments(category) {
    var entries = [];
    var rows = readRows(category);
    var groupTotals = {};

    for (var i = 0; i < rows.length; i++) {
      var d = rows[i];
      [d.nameI, d.weekI, d.wI, d.gI, d.gtI, d.gcI].forEach(function (f) { f.setCustomValidity(""); });

      var week = parseInt(d.weekI.value, 10);
      if (!d.item) { d.nameI.setCustomValidity("Enter the assessment name."); d.nameI.reportValidity(); return null; }
      if (!(week >= 1 && week <= 52)) { d.weekI.setCustomValidity("Enter a week from 1 to 52."); d.weekI.reportValidity(); return null; }

      var entry = { week: week, date: window.weekDateLabel(week), item: d.item, description: d.desc };

      if (d.mode === "group") {
        var t = num(d.gtI.value);
        if (!d.group) { d.gI.setCustomValidity("Name the group, e.g. Quizzes."); d.gI.reportValidity(); return null; }
        if (!(t >= 0 && t <= 100)) { d.gtI.setCustomValidity("Enter the group\u2019s total, 0 to 100."); d.gtI.reportValidity(); return null; }
        var k = d.group.toLowerCase();
        if (k in groupTotals && groupTotals[k] !== t) {
          d.gtI.setCustomValidity(d.group + " is already set to " + groupTotals[k] + "%. Use the same total.");
          d.gtI.reportValidity();
          return null;
        }
        groupTotals[k] = t;
        entry.group = d.group;
        entry.groupWeight = t;
      } else if (d.wI.value !== "") {
        var w = num(d.wI.value);
        if (!(w >= 0 && w <= 100)) { d.wI.setCustomValidity("Enter a weight from 0 to 100."); d.wI.reportValidity(); return null; }
        entry.weight = w;
      }
      entries.push(entry);
    }
    return { entries: entries, rows: evalFromRows(rows) };
  }

  ["winter"].forEach(function (c) {
    if (document.getElementById("assess-" + c)) resetRows(c);
  });

  // "Other components" editor (e.g. a final exam that has no week) + notes
  ["winter"].forEach(function (c) {
    var mount = document.getElementById("eval-editor-" + c);
    if (!mount) return;
    evalEditors[c] = window.buildEvalEditor(undefined, {
      startEmpty: true,
      hideTotal: true,
      addLabel: "+ Add other component (e.g. Final exam)",
      onChange: function () { refreshSummary(c); }
    });
    mount.appendChild(evalEditors[c].node);
    refreshSummary(c);
  });

  document.querySelectorAll(".btn-add-assess").forEach(function (btn) {
    btn.addEventListener("click", function () {
      createRow(btn.dataset.category).querySelector(".a-name").focus();
    });
  });

  // Dynamic rows: clear validation and update the summary as the student types
  document.addEventListener("input", function (e) {
    var row = e.target.closest && e.target.closest(".assess-row");
    if (row) {
      row.querySelectorAll("input").forEach(function (f) { f.setCustomValidity(""); });
      refreshSummary("winter");
    }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.closest && e.target.closest(".assess-row")) {
      e.preventDefault();
      e.target.closest(".modal-box").querySelector(".modal-confirm").click();
    }
  });

  function addCourse(toggleId) {
    var category = toggleId.replace("add-", "");
    var codeInput = document.getElementById("code-" + category);
    var nameInput = document.getElementById("name-" + category);
    var toggle = document.getElementById(toggleId);
    var grid = toggle.closest(".course-grid");

    var code = codeInput.value.trim();
    var name = nameInput.value.trim();

    codeInput.setCustomValidity("");
    nameInput.setCustomValidity("");

    if (!code) {
      codeInput.setCustomValidity("Enter a course code.");
      codeInput.reportValidity();
      return false;
    }
    var duplicate = Array.prototype.some.call(
      grid.querySelectorAll(".course-tile .code"),
      function (el) { return el.textContent.trim().toLowerCase() === code.toLowerCase(); }
    );
    if (duplicate) {
      codeInput.setCustomValidity(code + " is already in the list.");
      codeInput.reportValidity();
      return false;
    }

    var collected = collectAssessments(category);
    if (collected === null) return false;

    var other = evalEditors[category] ? evalEditors[category].read() : { rows: [], notes: "" };
    if (other === null) return false;

    var evalRows = collected.rows.concat(other.rows);

    var course = { code: code, name: name, workload: collected.entries };
    if (evalRows.length || other.notes) course.evaluation = { rows: evalRows, notes: other.notes };
    (window.USER_COURSES[category] = window.USER_COURSES[category] || []).push(course);
    window.saveUserCourses();

    counter += 1;
    window.addCourseTile(category, course, "mine-" + category + "-new-" + counter,
      { checked: true, removable: true });
    document.dispatchEvent(new Event("selectionchange-courses"));

    codeInput.value = "";
    nameInput.value = "";
    return true;
  }

  // "Add course" button in the popup
  document.querySelectorAll(".modal-confirm").forEach(function (btn) {
    btn.addEventListener("click", function (e) {
      var ok = addCourse(btn.htmlFor);
      if (!ok) e.preventDefault();                 // keep the popup open on errors
    });
  });

  document.querySelectorAll(".modal-box input[type='text']").forEach(function (input) {
    input.addEventListener("input", function () { input.setCustomValidity(""); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        input.closest(".modal-box").querySelector(".modal-confirm").click();
      }
    });
  });

  // Whenever a popup opens or closes: lock page scroll, reset fields on close
  document.querySelectorAll(".modal-toggle").forEach(function (toggle) {
    toggle.addEventListener("change", function () {
      var category = toggle.id.replace("add-", "");
      var code = document.getElementById("code-" + category);
      var name = document.getElementById("name-" + category);
      document.body.classList.toggle("modal-open", toggle.checked);
      if (toggle.checked) {
        code.focus();
      } else {
        code.value = name.value = "";
        resetRows(category);
        if (evalEditors[category]) evalEditors[category].reset();
        refreshSummary(category);
        code.setCustomValidity("");
        name.setCustomValidity("");
      }
    });
  });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    document.querySelectorAll(".modal-toggle:checked").forEach(function (t) { t.click(); });
  });
})();


// Calculate workload: swap the course picker for a week-by-week schedule.
(function () {
  "use strict";

  var selectionView = document.getElementById("selection-view");
  var workloadView = document.getElementById("workload-view");
  var results = document.getElementById("workload-results");
  var summary = document.getElementById("workload-summary");
  var evalResults = document.getElementById("evaluation-results");
  var evalToggle = document.getElementById("toggle-evaluation");
  var currentCourses = [];      // the courses selected when Calculate was pressed

  // "category|code" -> workload entries: shared courses from data.js plus this
  // user's own. Read at calculate time so newly added courses are included.
  function buildLookup() {
    var lookup = {};
    [window.COURSE_DATA || {}, window.USER_COURSES || {}].forEach(function (source) {
      Object.keys(source).forEach(function (category) {
        (source[category] || []).forEach(function (course) {
          lookup[category + "|" + course.code] = course.workload || [];
        });
      });
    });
    return lookup;
  }

  // "category|code" -> course object (for the name), shared courses plus this user's own
  function buildCourseMap() {
    var map = {};
    [window.COURSE_DATA || {}, window.USER_COURSES || {}].forEach(function (source) {
      Object.keys(source).forEach(function (category) {
        (source[category] || []).forEach(function (course) {
          map[category + "|" + course.code] = course;
        });
      });
    });
    return map;
  }

  function selectedCourses() {
    return Array.prototype.map.call(
      document.querySelectorAll('input[name="winter"]:checked'),
      function (el) { return { category: el.name, code: el.value }; }
    );
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // ----- calendar helpers -----
  var MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  var CAL_YEAR = window.TERM_YEAR;

  // "Jan. 5 - 9" / "Mar. 30 - Apr. 3" / "April 13 - 25" -> Date of the first day, or null
  function weekStart(label) {
    var m = /^\s*([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2})/.exec(label || "");
    if (!m) return null;
    var mi = MONTHS.indexOf(m[1].toLowerCase());
    return mi === -1 ? null : new Date(CAL_YEAR, mi, +m[2]);
  }

  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }

  function rangeLabel(from, to) { return window.formatDateRange(from, to); }

  // The date range for a week, taken from the shared course data (the most common label wins).
  // Dates a student typed in for their own assessments are ignored here: they belong to one
  // assessment, not to the whole week.
  function weekDateLabel(entriesByCourse, weekNum) {
    var shared = window.weekDateLabel(weekNum);
    if (shared) return shared;
    var counts = {};
    Object.keys(entriesByCourse).forEach(function (code) {
      entriesByCourse[code].forEach(function (entry) {
        if (entry.startDate || !entry.date) return;
        counts[entry.date] = (counts[entry.date] || 0) + 1;
      });
    });
    var best = "";
    Object.keys(counts).forEach(function (label) {
      if (!best || counts[label] > counts[best]) best = label;
    });
    return window.formatWeekRange(best);
  }

  function assignmentNode(entry) {
    var details = el("details", "assignment");
    details.appendChild(el("summary", "", entry.item));
    // Only assessments with a date range entered by the student show one
    if (entry.startDate && entry.endDate) {
      details.appendChild(el("p", "assignment-date", entry.date));
    }
    if (entry.group) {
      details.appendChild(el("p", "assignment-weight",
        "Part of " + entry.group + (entry.groupWeight >= 0 ? " (" + entry.groupWeight + "% total)" : "")));
    } else if (entry.weight >= 0) {
      details.appendChild(el("p", "assignment-weight", "Worth " + entry.weight + "% of your grade"));
    }
    details.appendChild(el("p", "assignment-desc",
      entry.description || "No description available yet."));
    return details;
  }

  // Each selected course gets one colour (0-5), used by its calendar column AND its
  // evaluation card. Courses with calendar columns come first, in the order selected.
  var colorIndex = {};
  function assignColors(courses, columns) {
    colorIndex = {};
    var n = 0;
    columns.concat(courses.filter(function (c) {
      return !columns.some(function (k) { return k.code === c.code; });
    })).forEach(function (c) { colorIndex[c.code] = n++ % 6; });
  }

  // Weekly calendar: one row per week (with its dates), one column per course.
  function render(courses) {
    var lookup = buildLookup();
    var courseMap = buildCourseMap();
    var byWeek = {};        // week -> { code: [entries] }
    var columns = [];       // courses that have workload data, in the order selected
    var missing = [];

    courses.forEach(function (c) {
      var entries = lookup[c.category + "|" + c.code];
      if (!entries || !entries.length) { missing.push(c.code); return; }
      columns.push(c);
      entries.forEach(function (entry) {
        var week = byWeek[entry.week] = byWeek[entry.week] || {};
        (week[c.code] = week[c.code] || []).push(entry);
      });
    });

    assignColors(courses, columns);

    results.textContent = "";
    summary.textContent = "Workload for: " + courses.map(function (c) { return c.code; }).join(", ");

    var weekNums = Object.keys(byWeek).map(Number).sort(function (a, b) { return a - b; });

    if (columns.length) {
      var scroller = el("div", "cal-scroll");
      scroller.tabIndex = 0;                       // lets keyboard users scroll sideways
      scroller.setAttribute("role", "region");
      scroller.setAttribute("aria-label", "Weekly workload calendar");

      var table = el("table", "cal-table");

      // Header row: Week | course | course | ...
      var thead = el("thead");
      var headRow = el("tr");
      var corner = el("th", "cal-corner", "Week");
      corner.scope = "col";
      headRow.appendChild(corner);
      columns.forEach(function (c, i) {
        var th = el("th", "cal-course cal-color-" + colorIndex[c.code]);
        th.scope = "col";
        th.appendChild(el("span", "cal-course-code", c.code));
        var course = courseMap[c.category + "|" + c.code];
        if (course && course.name) th.appendChild(el("span", "cal-course-name", course.name));
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);

      var tbody = el("tbody");
      var prevNum = null, prevStart = null;

      weekNums.forEach(function (weekNum) {
        var label = weekDateLabel(byWeek[weekNum], weekNum);
        var start = weekStart(label);

        // A whole week missing between two consecutive week numbers (e.g. reading week)
        if (prevNum !== null && weekNum === prevNum + 1 && start && prevStart &&
            Math.round((start - prevStart) / 86400000) === 14) {
          var breakStart = addDays(prevStart, 7);
          var breakRow = el("tr", "cal-break");
          var breakHead = el("th", "cal-week", "Break");
          breakHead.scope = "row";
          breakHead.appendChild(el("span", "cal-week-dates", rangeLabel(breakStart, addDays(breakStart, 4))));
          breakRow.appendChild(breakHead);
          var breakCell = el("td", "", "No scheduled coursework this week");
          breakCell.colSpan = columns.length;
          breakRow.appendChild(breakCell);
          tbody.appendChild(breakRow);
        }

        var row = el("tr");
        var head = el("th", "cal-week", "Week " + weekNum);
        head.scope = "row";
        if (label) head.appendChild(el("span", "cal-week-dates", label));
        row.appendChild(head);

        columns.forEach(function (c, i) {
          var cell = el("td", "cal-cell cal-color-" + colorIndex[c.code]);
          var entries = byWeek[weekNum][c.code];
          if (entries && entries.length) {
            entries.forEach(function (entry) { cell.appendChild(assignmentNode(entry)); });
          } else {
            cell.classList.add("cal-empty");
            cell.setAttribute("aria-label", "Nothing scheduled");
          }
          row.appendChild(cell);
        });

        tbody.appendChild(row);
        prevNum = weekNum;
        if (start) prevStart = start;
      });

      table.appendChild(tbody);
      scroller.appendChild(table);
      results.appendChild(scroller);
    }

    if (missing.length) {
      results.appendChild(el("p", "workload-note",
        "No workload information is available yet for: " + missing.join(", ") + "."));
    }
  }

  // Read-only view of a student's own breakdown: components, weights, total, notes
  function customEvalView(card, course, c) {
    var ev = course.evaluation;
    var body = el("div", "eval-body");

    if (ev && ev.rows && ev.rows.length) {
      var list = el("ul", "eval-list");
      var total = 0;
      ev.rows.forEach(function (r) {
        var li = el("li");
        var label = el("span", "eval-item", r.name);
        if (r.count > 1) label.appendChild(el("small", "eval-sub", r.count + " items"));
        li.appendChild(label);
        li.appendChild(el("span", "eval-pct", r.weight + "%"));
        list.appendChild(li);
        total += Number(r.weight) || 0;
      });
      total = Math.round(total * 100) / 100;
      var tot = el("li", "eval-sum" + (total !== 100 ? " off" : ""));
      tot.appendChild(el("span", "eval-item", "Total"));
      tot.appendChild(el("span", "eval-pct", total + "%"));
      list.appendChild(tot);
      body.appendChild(list);
      if (total !== 100) {
        body.appendChild(el("p", "eval-warn", "These weights don\u2019t add up to 100%. Check your syllabus and edit if needed."));
      }
    }
    if (ev && ev.notes) body.appendChild(el("p", "eval-text eval-notes-text", ev.notes));
    if (!ev || (!(ev.rows && ev.rows.length) && !ev.notes)) {
      body.appendChild(el("p", "eval-empty",
        "You haven\u2019t entered an evaluation breakdown for this course yet. Check your syllabus and add it here."));
    }

    var edit = el("button", "btn btn-edit eval-edit-btn",
      ev && ((ev.rows && ev.rows.length) || ev.notes) ? "Edit breakdown" : "Add breakdown");
    edit.type = "button";
    edit.addEventListener("click", function () { customEvalEdit(card, course, c); });
    body.appendChild(edit);
    card.appendChild(body);
  }

  // Inline editor: replaces the card body until Save or Cancel
  function customEvalEdit(card, course, c) {
    var old = card.querySelector(".eval-body");
    var editor = window.buildEvalEditor(course.evaluation);
    var box = el("div", "eval-body eval-editing");
    box.appendChild(editor.node);

    var actions = el("div", "eval-actions");
    var cancel = el("button", "btn btn-edit", "Cancel");
    cancel.type = "button";
    var save = el("button", "btn btn-yellow", "Save breakdown");
    save.type = "button";
    actions.appendChild(cancel);
    actions.appendChild(save);
    box.appendChild(actions);

    cancel.addEventListener("click", function () { box.replaceWith(old); });
    save.addEventListener("click", function () {
      var value = editor.read();
      if (value === null) return;
      if (value.rows.length || value.notes) course.evaluation = value;
      else delete course.evaluation;
      window.saveUserCourses();
      renderEvaluations(currentCourses);        // redraw with the saved breakdown
    });

    old.replaceWith(box);
    var first = box.querySelector(".ev-name");
    if (first) first.focus();
  }

  // One card per selected course, with its evaluation breakdown
  function renderEvaluations(courses) {
    var evaluations = window.COURSE_EVALUATIONS || {};
    var courseMap = buildCourseMap();
    var missing = [];

    evalResults.textContent = "";

    courses.forEach(function (c) {
      var course = courseMap[c.category + "|" + c.code];
      var isCustom = !!course && (window.USER_COURSES[c.category] || []).indexOf(course) !== -1;
      var text = (evaluations[c.category] || {})[c.code];

      // Shared courses without a breakdown in the sheet are reported at the bottom;
      // the student's own courses always get a card they can fill in.
      if (!isCustom && !text) { missing.push(c.code); return; }

      var card = el("section", "week-card eval-card cal-color-" + (colorIndex[c.code] || 0));
      var title = el("h3", "week", c.code);
      if (course && course.name) title.appendChild(el("span", "eval-course-name", " \u2013 " + course.name));
      if (isCustom) title.appendChild(el("span", "eval-custom-tag", "Your course"));
      card.appendChild(title);

      if (isCustom) {
        customEvalView(card, course, c);
      } else {
        // The sheet text starts with an "Evaluation Breakdown:" line; the card title covers that
        text = text.replace(/^\s*Evaluation Breakdown:?\s*/i, "");
        card.appendChild(el("p", "eval-text", text));
      }
      evalResults.appendChild(card);
    });

    if (missing.length) {
      evalResults.appendChild(el("p", "workload-note",
        "No evaluation breakdown is available yet for: " + missing.join(", ") + "."));
    }
  }

  // Switch the page between the weekly schedule and the evaluation breakdowns
  function showEvaluation(on) {
    if (on) renderEvaluations(currentCourses);
    results.hidden = on;
    evalResults.hidden = !on;
    summary.textContent = (on ? "Course evaluation for: " : "Workload for: ") +
      currentCourses.map(function (c) { return c.code; }).join(", ");
    evalToggle.textContent = on ? "Show workload schedule" : "Show course evaluation";
    evalToggle.setAttribute("aria-pressed", on ? "true" : "false");
  }

  evalToggle.addEventListener("click", function () {
    showEvaluation(evalResults.hidden);
  });

  // Always-visible action bar: shows how many courses are picked and enables the button
  var calcBtn = document.querySelector(".calculate");
  var countLabel = document.getElementById("selected-count");
  function updateActionBar() {
    var n = selectedCourses().length;
    countLabel.textContent = n === 0 ? "No courses selected" : n + (n === 1 ? " course selected" : " courses selected");
    calcBtn.setAttribute("aria-disabled", n === 0 ? "true" : "false");
    calcBtn.classList.toggle("is-ready", n > 0);
  }
  document.querySelector(".course-form").addEventListener("change", updateActionBar);
  document.querySelector(".course-form").addEventListener("reset", function () { setTimeout(updateActionBar, 0); });
  document.addEventListener("selectionchange-courses", updateActionBar);
  updateActionBar();

  calcBtn.addEventListener("click", function () {
    var courses = selectedCourses();
    if (!courses.length) return;           // button is visibly inactive until a course is picked
    currentCourses = courses;
    render(courses);
    showEvaluation(false);                 // always open on the workload schedule
    selectionView.hidden = true;
    workloadView.hidden = false;
    window.scrollTo(0, 0);
  });

  document.getElementById("edit-courses").addEventListener("click", function () {
    if (!window.confirm("Warning: are you sure you want to edit your courses?")) return;
    workloadView.hidden = true;
    selectionView.hidden = false;   // selections are kept
    window.scrollTo(0, 0);
  });
})();


// Keyboard users: when a hidden checkbox receives focus, keep its visible tile in view.
// (Mouse clicks never scroll, because the checkboxes are fixed to the viewport in the CSS.)
document.addEventListener("focusin", function (e) {
  var box = e.target;
  if (!box.matches || !box.matches('.course-grid input[type="checkbox"]')) return;
  var tile = box.nextElementSibling;
  if (tile && tile.scrollIntoView) tile.scrollIntoView({ block: "nearest" });
});
