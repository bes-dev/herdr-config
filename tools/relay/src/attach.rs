//! The files a message is about: the paths its text names, found on disk.
//!
//! A name is taken as the agent means it: a full path, one from the folder it works
//! in or from its repository's root, the end of a path it wrote or read or of one
//! somewhere in the project (`main.js`, `chat-file/main.js`), or a file beside one it
//! touched. Only what is a file counts. A name several files answer to goes to the one
//! the agent touched, else to the one nearest its folder; when that doesn't tell them
//! apart it is left out.

use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};
use std::process::Command;

/// A path named in a text, and the line named with it.
#[derive(Debug, PartialEq)]
pub struct Named {
    pub path: String,
    pub line: Option<u32>,
}

/// A file found for a name.
#[derive(Debug, PartialEq)]
pub struct Found {
    pub file: PathBuf,
    pub line: Option<u32>,
}

const NAMED: usize = 40; // names taken from one text
const LONG: usize = 240; // characters a name is at most
const WALKED: usize = 20_000; // files listed of a folder that is no repository
const DEEP: usize = 8; // folders down such a listing goes

/// Files known by a name without an extension.
const PLAIN: [&str; 12] = [
    "Makefile",
    "Dockerfile",
    "LICENSE",
    "README",
    "CHANGELOG",
    "Justfile",
    "Procfile",
    "Gemfile",
    "Rakefile",
    "Brewfile",
    "Jenkinsfile",
    "Caddyfile",
];
/// Folders a listing passes over.
const PASSED: [&str; 6] = ["node_modules", "target", "dist", "build", "vendor", "__pycache__"];
/// What stands around a name, not in it.
const AROUND: &[char] = &[
    '(', ')', '[', ']', '{', '}', '<', '>', '"', '\'', '`', ',', ';', '!', '?', '*', '«', '»', '“', '”',
];

/// The paths `text` names, in order, each once. Fenced code is passed over: what it
/// names is its own business.
pub fn named(text: &str) -> Vec<Named> {
    let mut out: Vec<Named> = Vec::new();
    let mut add = |name: Option<Named>| {
        if let Some(name) = name {
            if out.len() < NAMED && !out.iter().any(|known| known.path == name.path) {
                out.push(name);
            }
        }
    };
    let mut fenced = false;
    for line in text.lines() {
        if line.trim_start().starts_with("```") {
            fenced = !fenced;
            continue;
        }
        if fenced {
            continue;
        }
        // What is set off may hold spaces: `a b.md`, [x](a b.md), "a b.md". Its words aren't names of their own.
        let mut words = line.replace("%20", "\u{a0}");
        for (open, close) in [("`", "`"), ("](", ")"), ("\"", "\""), ("<", ">")] {
            let mut from = 0;
            while let Some(at) = words[from..].find(open).map(|at| from + at + open.len()) {
                let Some(end) = words[at..].find(close).map(|end| at + end) else {
                    break;
                };
                if words[at..end].contains([' ', '\u{a0}']) {
                    add(name(&words[at..end].replace('\u{a0}', " "), true));
                    words.replace_range(at..end, &" ".repeat(end - at));
                }
                from = end + close.len();
            }
        }
        for word in words.split_whitespace() {
            // A link's target is the name, not its text.
            add(name(word.rfind("](").map_or(word, |at| &word[at + 2..]), false));
        }
    }
    out
}

/// A word as a path, when it can be one. `whole`: it was set off, so spaces are its own.
fn name(word: &str, whole: bool) -> Option<Named> {
    let word = word
        .trim_start_matches(AROUND)
        .trim_end_matches(|c| AROUND.contains(&c) || c == '.' || c == ':');
    let word = word.strip_prefix("file://").unwrap_or(word);
    if word.is_empty() || word.len() > LONG || word.contains("://") || word.starts_with("www.") || (!whole && word.contains(' ')) {
        return None;
    }
    if word.contains(['*', '<', '>', '{', '}', '|', '$', '\\', '=']) {
        return None;
    }
    let (path, line) = lined(word);
    let last = path.rsplit('/').next()?;
    let sorted = last.rsplit_once('.').is_some_and(|(stem, end)| {
        !stem.is_empty()
            && (1..=8).contains(&end.len())
            && end.chars().all(|c| c.is_ascii_alphanumeric())
            && end.chars().any(|c| c.is_ascii_alphabetic())
    });
    // An address (a@b.com), a version (v1.2), a number: no path.
    let worded = last.chars().any(|c| c.is_alphabetic()) && !(path.contains('@') && !path.contains('/'));
    let pathed = path.contains('/') && !last.is_empty() && path.split('/').all(|part| !part.contains(' ') || whole);
    ((sorted && worded) || (pathed && worded) || PLAIN.contains(&path)).then(|| Named {
        path: path.to_string(),
        line,
    })
}

/// A word without the line named after it: `a.rs:12`, `a.rs:12:3`, `a.rs:12-40`, `a.rs#L12`.
fn lined(word: &str) -> (&str, Option<u32>) {
    if let Some((path, anchor)) = word.split_once("#L") {
        let digits: String = anchor.chars().take_while(char::is_ascii_digit).collect();
        return (path, digits.parse().ok());
    }
    let mut parts = word.splitn(3, ':');
    let (path, first) = (parts.next().unwrap_or(word), parts.next());
    let digits: String = first.unwrap_or("").chars().take_while(char::is_ascii_digit).collect();
    match (first, digits.parse()) {
        (Some(_), Ok(line)) if !digits.is_empty() => (path, Some(line)),
        (Some(_), _) => (word, None),
        _ => (path, None),
    }
}

/// Where the names of an agent are looked for.
pub struct Place {
    cwd: PathBuf,
    home: PathBuf,
    root: Option<PathBuf>,
    /// The files the agent wrote or read, as they are on disk.
    touched: Vec<PathBuf>,
    /// The project's files: listed once, when a name needs them.
    listed: Option<Vec<PathBuf>>,
}

impl Place {
    pub fn new(cwd: &str, touched: &[String]) -> Place {
        let cwd = PathBuf::from(cwd);
        let root = Command::new("git")
            .arg("-C")
            .arg(&cwd)
            .args(["rev-parse", "--show-toplevel"])
            .output()
            .ok()
            .filter(|out| out.status.success())
            .map(|out| PathBuf::from(String::from_utf8_lossy(&out.stdout).trim()));
        let home = PathBuf::from(std::env::var("HOME").unwrap_or_default());
        let mut place = Place {
            cwd,
            home,
            root,
            touched: Vec::new(),
            listed: None,
        };
        place.touched = touched.iter().filter_map(|path| place.direct(path)).collect();
        place
    }

    /// The file `path` is when it says where it is: in full, from the home folder, from
    /// the agent's folder or its repository's root.
    fn direct(&self, path: &str) -> Option<PathBuf> {
        let from = match path.strip_prefix("~/") {
            Some(rest) => vec![self.home.join(rest)],
            None if Path::new(path).is_absolute() => vec![PathBuf::from(path)],
            None => std::iter::once(&self.cwd)
                .chain(&self.root)
                .map(|folder| folder.join(path))
                .collect(),
        };
        from.into_iter().find_map(file)
    }

    /// The project's files, without what git ignores; of a folder that is no
    /// repository, what a bounded walk finds.
    fn listed(&mut self) -> &[PathBuf] {
        if self.listed.is_none() {
            let root = self.root.clone().unwrap_or_else(|| self.cwd.clone());
            let tracked = self.root.as_ref().and_then(|root| {
                let out = Command::new("git")
                    .arg("-C")
                    .arg(root)
                    .args(["ls-files", "-co", "--exclude-standard", "-z"])
                    .output()
                    .ok()?;
                out.status.success().then(|| {
                    String::from_utf8_lossy(&out.stdout)
                        .split('\0')
                        .filter(|p| !p.is_empty())
                        .map(|p| root.join(p))
                        .collect()
                })
            });
            self.listed = Some(tracked.unwrap_or_else(|| {
                let mut found = Vec::new();
                walk(&root, DEEP, &mut found);
                found
            }));
        }
        self.listed.as_deref().unwrap_or(&[])
    }

    /// The file a name stands for, if it stands for one.
    pub fn find(&mut self, name: &Named) -> Option<Found> {
        let found = |file| Some(Found { file, line: name.line });
        if let Some(file) = self.direct(&name.path) {
            return found(file);
        }
        let path = Path::new(name.path.trim_start_matches("./"));
        if path.is_absolute() || name.path.starts_with("~/") || path.components().any(|part| part == Component::ParentDir) {
            return None;
        }
        // A file the agent touched, by the end of its path.
        if let Some(file) = self.touched.iter().find(|known| known.ends_with(path)).cloned() {
            return found(file);
        }
        // As the end of a path in the project: the only one, else the one nearest the agent's folder.
        let cwd = self.cwd.clone();
        let mut ends: Vec<PathBuf> = self.listed().iter().filter(|known| known.ends_with(path)).cloned().collect();
        let far = |known: &PathBuf| match known.strip_prefix(&cwd) {
            Ok(inside) => inside.components().count(),
            Err(_) => usize::MAX, // elsewhere: none nearer than another
        };
        ends.sort_by_key(far);
        match ends.as_slice() {
            [only] => file(only.clone()).and_then(found),
            [nearest, next, ..] if far(nearest) < far(next) => file(nearest.clone()).and_then(found),
            [_, ..] => None,
            // Nowhere in the project: beside a file the agent touched (its notes, a scratch folder).
            [] => self
                .touched
                .iter()
                .filter_map(|known| known.parent())
                .find_map(|folder| file(folder.join(path)))
                .and_then(found),
        }
    }

    /// The files of a message: the ones its agent wrote (kept when gone: `None`), then
    /// the ones its text names, each once.
    pub fn of(&mut self, text: &str, wrote: &[String]) -> Vec<(String, Option<Found>)> {
        let mut seen = HashSet::new();
        let mut out = Vec::new();
        for path in wrote {
            let found = self.direct(path).map(|file| Found { file, line: None });
            if seen.insert(found.as_ref().map_or(PathBuf::from(path), |f| f.file.clone())) {
                out.push((path.clone(), found));
            }
        }
        for name in named(text) {
            if let Some(found) = self.find(&name) {
                if seen.insert(found.file.clone()) {
                    out.push((name.path, Some(found)));
                } else if let Some((_, Some(known))) = out
                    .iter_mut()
                    .find(|(_, known)| known.as_ref().is_some_and(|k| k.file == found.file))
                {
                    known.line = known.line.or(found.line);
                }
            }
        }
        out
    }
}

/// `path` as it really is on disk, when it is a file.
fn file(path: PathBuf) -> Option<PathBuf> {
    let real = std::fs::canonicalize(path).ok()?;
    real.is_file().then_some(real)
}

fn walk(folder: &Path, deep: usize, found: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(folder) else { return };
    for entry in entries.flatten() {
        let (path, name) = (entry.path(), entry.file_name());
        let name = name.to_string_lossy();
        if found.len() >= WALKED || name.starts_with('.') {
            continue;
        }
        match entry.file_type() {
            Ok(kind) if kind.is_dir() && deep > 0 && !PASSED.contains(&name.as_ref()) => walk(&path, deep - 1, found),
            Ok(kind) if kind.is_file() => found.push(path),
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(text: &str) -> Vec<(String, Option<u32>)> {
        named(text).into_iter().map(|n| (n.path, n.line)).collect()
    }

    fn plain(text: &str) -> Vec<String> {
        named(text).into_iter().map(|n| n.path).collect()
    }

    #[test]
    fn names_in_a_text() {
        assert_eq!(
            names("See `docs/plan.md` and src/a.rs:42, also README.md. (report.pdf) ~/notes/todo.txt#L7 ./tools/run.sh:3:9"),
            [
                ("docs/plan.md".into(), None),
                ("src/a.rs".into(), Some(42)),
                ("README.md".into(), None),
                ("report.pdf".into(), None),
                ("~/notes/todo.txt".into(), Some(7)),
                ("./tools/run.sh".into(), Some(3)),
            ]
        );
        assert_eq!(
            plain("[the plan](../up/file.csv), **bold.md**, /abs/path/x.json; tools/run and the Makefile"),
            ["../up/file.csv", "bold.md", "/abs/path/x.json", "tools/run", "Makefile"]
        );
        assert_eq!(
            plain("In `My Notes/plan v2.md` and [it](a%20b.md) and \"two words.txt\""),
            ["My Notes/plan v2.md", "a b.md", "two words.txt"]
        );
        assert_eq!(plain("file:///tmp/x.md lines a.rs:12-40"), ["/tmp/x.md", "a.rs"]);
        assert_eq!(plain("New: `file.png`. And (see `b.md`), \"c.md\"."), ["file.png", "b.md", "c.md"]);
    }

    #[test]
    fn what_is_no_name() {
        assert!(
            plain("https://example.com/x.html www.site.org/a.md mail a@b.com v1.2.0 3.14 12:30 src/*.rs <name>.md $HOME/x.md a=b.c")
                .is_empty()
        );
        assert!(plain("```sh\ncat docs/plan.md\n```").is_empty());
        // What only looks like a name is looked up and found nowhere.
        assert_eq!(plain("words and/or e.g. nothing"), ["and/or", "e.g"]);
        // and/or: looked up, found nowhere
    }

    #[test]
    fn finds_them_on_disk() {
        let root = std::env::temp_dir().join(format!("relay-attach-{}", std::process::id()));
        for file in [
            "app/src/main.js",
            "app/docs/plan.md",
            "lib/main.js",
            "lib/util/deep/main.js",
            "other/notes.md",
            "app/src/only.rs",
            "scratch/draft.md",
        ] {
            let path = root.join(file);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, "x").unwrap();
        }
        let root = std::fs::canonicalize(&root).unwrap();
        let at = |file: &str| Some(root.join(file));
        let cwd = root.join("app");
        let mut place = Place {
            cwd: cwd.clone(),
            home: root.clone(),
            root: None,
            touched: Vec::new(),
            listed: None,
        };
        let mut find = |place: &mut Place, path: &str| {
            place
                .find(&Named {
                    path: path.into(),
                    line: None,
                })
                .map(|f| f.file)
        };
        // From the folder, in full, from home; a folder is no file.
        assert_eq!(find(&mut place, "docs/plan.md"), at("app/docs/plan.md"));
        assert_eq!(find(&mut place, root.join("lib/main.js").to_str().unwrap()), at("lib/main.js"));
        assert_eq!(find(&mut place, "~/other/notes.md"), at("other/notes.md"));
        assert_eq!(find(&mut place, "docs"), None);
        // By the end of its path: the only one, the nearest one.
        assert_eq!(find(&mut place, "only.rs"), at("app/src/only.rs"));
        assert_eq!(find(&mut place, "plan.md"), at("app/docs/plan.md"));
        assert_eq!(find(&mut place, "main.js"), at("app/src/main.js"));
        assert_eq!(find(&mut place, "nope.md"), None);
        // From elsewhere nothing tells two apart, until the agent touched one.
        let mut place = Place {
            cwd: root.join("other"),
            home: root.clone(),
            root: None,
            touched: Vec::new(),
            listed: None,
        };
        place.listed = Some(
            ["lib/main.js", "lib/util/deep/main.js", "app/src/main.js"]
                .iter()
                .map(|f| root.join(f))
                .collect(),
        );
        assert_eq!(find(&mut place, "main.js"), None);
        assert_eq!(find(&mut place, "deep/main.js"), at("lib/util/deep/main.js"));
        place.touched = vec![root.join("lib/main.js")];
        assert_eq!(find(&mut place, "main.js"), at("lib/main.js"));
        // Beside what it touched only what the project doesn't have.
        assert_eq!(find(&mut place, "draft.md"), None);
        place.touched = vec![root.join("scratch/x.md")];
        assert_eq!(find(&mut place, "draft.md"), at("scratch/draft.md"));
        // A message: what was written first, each file once, a written one kept when gone.
        let mut place = Place {
            cwd,
            home: root.clone(),
            root: None,
            touched: Vec::new(),
            listed: None,
        };
        let of = place.of(
            "Wrote docs/plan.md:7 and src/main.js, see only.rs",
            &["docs/plan.md".into(), "gone.md".into()],
        );
        let files: Vec<_> = of
            .iter()
            .map(|(path, found)| (path.as_str(), found.as_ref().map(|f| (f.file.clone(), f.line))))
            .collect();
        assert_eq!(
            files,
            [
                ("docs/plan.md", Some((root.join("app/docs/plan.md"), Some(7)))),
                ("gone.md", None),
                ("src/main.js", Some((root.join("app/src/main.js"), None))),
                ("only.rs", Some((root.join("app/src/only.rs"), None))),
            ]
        );
        std::fs::remove_dir_all(root).unwrap();
    }
}
