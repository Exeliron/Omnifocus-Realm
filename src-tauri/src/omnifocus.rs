use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::PathBuf;
use std::time::{Duration, Instant};
use tokio::process::Command;
use tokio::sync::Mutex;

use crate::seed::{create_default_regions, DEFAULT_GTD_TAGS};
use crate::types::{
    AddQuestInput, CreateLandmarkInput, Landmark, MapSidecarMeta, OmniFocusStatus, Quest, Region,
    ReorderQuestInput, UnstickQuestInput, UpdateLandmarkPatch, UpdateQuestPatch,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawTask {
    pub id: String,
    #[serde(default)]
    pub omni_focus_id: Option<String>,
    pub landmark_id: Option<String>,
    pub region_id: Option<String>,
    pub title: String,
    #[serde(default)]
    pub note: String,
    pub status: String,
    pub flagged: bool,
    pub waiting: bool,
    pub someday: bool,
    #[serde(default)]
    pub repeating: Option<bool>,
    #[serde(default)]
    pub repeat_summary: Option<String>,
    #[serde(default)]
    pub due_date: Option<String>,
    #[serde(default)]
    pub defer_date: Option<String>,
    #[serde(default)]
    pub estimated_minutes: Option<i64>,
    #[serde(default)]
    pub tags: Vec<String>,
    pub order: i64,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub completed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawProject {
    pub id: String,
    #[serde(default)]
    pub omni_focus_id: Option<String>,
    pub region_id: String,
    pub name: String,
    #[serde(default)]
    pub note: String,
    pub kind: String,
    #[serde(default)]
    pub is_single_action_list: bool,
    pub status: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub last_reviewed_at: Option<String>,
    #[serde(default)]
    pub completed_at: Option<String>,
    #[serde(default)]
    pub tasks: Vec<RawTask>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawFolder {
    pub id: String,
    #[serde(default)]
    pub omni_focus_id: Option<String>,
    pub name: String,
    pub order: usize,
    #[serde(default)]
    pub projects: Vec<RawProject>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawRealm {
    pub folders: Vec<RawFolder>,
    pub inbox: Vec<RawTask>,
}

const OMNI_AUTO_JXA_WRAPPER: &str = r#"
function run(argv) {
  const app = Application("OmniFocus");
  return app.evaluateJavascript("(function(input){\n" + argv[0] + "\n})(" + argv[1] + ")");
}
"#;

const OMNI_CORE_HELPERS: &str = r#"
  function mapTask(t, landmarkId, regionId, idx) {
    const fTag = Tag.forecastTag ? Tag.forecastTag.name : null;
    const tagNames = t.tags.map(tg => tg.name);
    return {
      id: t.id.primaryKey,
      omniFocusId: t.id.primaryKey,
      landmarkId: landmarkId,
      regionId: regionId,
      title: t.name || "Untitled Quest",
      note: t.note || "",
      status: t.completed ? "completed" : "active",
      flagged: Boolean(t.flagged) || Boolean(fTag && tagNames.includes(fTag)),
      waiting: tagNames.some(n => n.toLowerCase() === "waiting"),
      someday: tagNames.some(n => n.toLowerCase() === "someday"),
      repeating: Boolean(t.repetitionRule),
      repeatSummary: t.repetitionRule ? "Repeats" : null,
      dueDate: t.dueDate ? t.dueDate.toISOString() : null,
      deferDate: t.deferDate ? t.deferDate.toISOString() : null,
      estimatedMinutes: (typeof t.estimatedMinutes === "number" && t.estimatedMinutes > 0) ? t.estimatedMinutes : null,
      tags: tagNames,
      order: idx,
      createdAt: t.added ? t.added.toISOString() : new Date().toISOString(),
      updatedAt: t.modified ? t.modified.toISOString() : new Date().toISOString(),
      completedAt: t.completionDate ? t.completionDate.toISOString() : null,
    };
  }

  function mapProjectShell(p, fId) {
    let status = "active";
    if (p.status === Project.Status.OnHold) status = "someday";
    else if (p.status === Project.Status.Done) status = "completed";
    else if (p.status === Project.Status.Dropped) status = "dropped";
    const pId = p.id.primaryKey;
    const pName = p.name || "Untitled Project";
    const isSal = Boolean(p.containsSingletonActions) || pName.toLowerCase() === "single actions";
    return {
      id: pId,
      omniFocusId: pId,
      regionId: fId,
      name: pName,
      note: p.note || "",
      kind: p.sequential ? "sequential" : "parallel",
      isSingleActionList: isSal,
      status: status,
      createdAt: (p.task && p.task.added) ? p.task.added.toISOString() : new Date().toISOString(),
      updatedAt: (p.task && p.task.modified) ? p.task.modified.toISOString() : new Date().toISOString(),
      lastReviewedAt: p.lastReviewDate ? p.lastReviewDate.toISOString() : null,
      completedAt: p.completionDate ? p.completionDate.toISOString() : null,
      tasks: [],
    };
  }

  function ensureTag(name) {
    let found = flattenedTags.byName(name);
    if (!found) {
      found = new Tag(name);
    }
    return found;
  }

  function applyExtraTags(task, tags, waiting, energy) {
    let list = Array.isArray(tags) ? tags.slice() : [];
    if (waiting && !list.some(t => t.toLowerCase() === "waiting")) list.push("Waiting");
    if (energy === "low" && !list.some(t => t.toLowerCase() === "low energy")) list.push("Low Energy");
    if (energy === "high" && !list.some(t => t.toLowerCase() === "deep focus")) list.push("Deep Focus");
    for (const tName of Array.from(new Set(list))) {
      const tg = ensureTag(tName);
      if (tg) task.addTag(tg);
    }
  }

  function findOrCreateSal(folder) {
    const isSal = p =>
      p.status === Project.Status.Active &&
      (Boolean(p.containsSingletonActions) || (p.name || "").toLowerCase() === "single actions");
    let sal = folder.projects.find(isSal) || folder.flattenedProjects.find(isSal);
    if (!sal) {
      sal = new Project("Single Actions", folder.ending);
      sal.containsSingletonActions = true;
    }
    return sal;
  }
"#;

fn omni_read_realm_fn() -> String {
    format!(
        r#"
        {}
        function readRawRealm() {{
          const cutoffMs = Date.now() - 14 * 86400000;
          const outFolders = folders
            .filter(f => f.status === Folder.Status.Active)
            .map((f, fIdx) => {{
              const fId = f.id.primaryKey;
              const projs = f.flattenedProjects.map(p => {{
                const shell = mapProjectShell(p, fId);
                shell.tasks = shell.status === "dropped"
                  ? []
                  : p.tasks
                      .filter(t =>
                        t.taskStatus !== Task.Status.Dropped &&
                        (!t.completed || (t.completionDate && t.completionDate.getTime() >= cutoffMs))
                      )
                      .map((t, i) => mapTask(t, shell.isSingleActionList ? null : shell.id, fId, i));
                return shell;
              }});
              return {{ id: fId, omniFocusId: fId, name: f.name, order: fIdx, projects: projs }};
            }});

          const outInbox = inbox
            .filter(t => !t.completed && t.taskStatus !== Task.Status.Dropped)
            .map((t, i) => mapTask(t, null, null, i));

          return {{ folders: outFolders, inbox: outInbox }};
        }}
        "#,
        OMNI_CORE_HELPERS
    )
}

fn find_omnifocus_app_path() -> Option<String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let candidates = [
        PathBuf::from("/Applications/OmniFocus.app"),
        PathBuf::from(home).join("Applications/OmniFocus.app"),
        PathBuf::from("/Applications/Setapp/OmniFocus.app"),
    ];
    for p in candidates {
        if p.exists() {
            return Some(p.to_string_lossy().to_string());
        }
    }
    None
}

async fn run_jxa<T: for<'de> Deserialize<'de>>(script: &str) -> Result<T, String> {
    let output = tokio::time::timeout(
        Duration::from_secs(20),
        Command::new("osascript")
            .args(["-l", "JavaScript", "-e", script])
            .output(),
    )
    .await
    .map_err(|_| "OmniFocus JXA command timed out".to_string())?
    .map_err(|e| format!("Failed to run osascript: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "OmniFocus JXA command failed".into()
        } else {
            stderr
        });
    }
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    serde_json::from_str::<T>(&stdout).map_err(|e| format!("Failed parsing JXA JSON: {}", e))
}

async fn run_omni_auto<T: for<'de> Deserialize<'de>>(
    body: &str,
    payload: Value,
) -> Result<T, String> {
    let safe_payload = serde_json::to_string(&payload)
        .map_err(|e| e.to_string())?
        .replace('\u{2028}', "\\u2028")
        .replace('\u{2029}', "\\u2029");

    let output = tokio::time::timeout(
        Duration::from_secs(20),
        Command::new("osascript")
            .args([
                "-l",
                "JavaScript",
                "-e",
                OMNI_AUTO_JXA_WRAPPER,
                "--",
                body,
                &safe_payload,
            ])
            .output(),
    )
    .await
    .map_err(|_| "OmniFocus automation timed out".to_string())?
    .map_err(|e| format!("Failed to run osascript: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "OmniFocus automation failed".into()
        } else {
            stderr
        });
    }
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    serde_json::from_str::<T>(&stdout)
        .map_err(|e| format!("Failed parsing Omni Automation JSON: {}", e))
}

struct BridgeCache {
    last_synced_at: Option<String>,
    cached_status: Option<(OmniFocusStatus, Instant)>,
    fresh_raw_realm: Option<(RawRealm, Instant)>,
    last_known_raw_realm: Option<(RawRealm, Instant)>,
}

pub struct OmniFocusBridge {
    cache: std::sync::Mutex<BridgeCache>,
    write_lock: Mutex<()>,
}

impl OmniFocusBridge {
    pub fn new() -> Self {
        Self {
            cache: std::sync::Mutex::new(BridgeCache {
                last_synced_at: None,
                cached_status: None,
                fresh_raw_realm: None,
                last_known_raw_realm: None,
            }),
            write_lock: Mutex::new(()),
        }
    }

    fn cache_raw_realm(&self, raw: RawRealm) {
        let mut c = self.cache.lock().unwrap();
        let now = Instant::now();
        c.fresh_raw_realm = Some((raw.clone(), now));
        c.last_known_raw_realm = Some((raw, now));
        c.last_synced_at = Some(Utc::now().to_rfc3339());
    }

    fn patch_cached_realm<F: FnOnce(&mut RawRealm)>(&self, mutator: F) {
        let mut c = self.cache.lock().unwrap();
        if let Some((ref mut raw, ref mut ts)) = c.last_known_raw_realm {
            mutator(raw);
            let now = Instant::now();
            *ts = now;
            let cloned = raw.clone();
            c.fresh_raw_realm = Some((cloned, now));
            c.last_synced_at = Some(Utc::now().to_rfc3339());
        }
    }

    fn invalidate_status(&self) {
        let mut c = self.cache.lock().unwrap();
        c.cached_status = None;
    }

    fn remove_task_from_raw(raw: &mut RawRealm, task_id: &str) -> Option<RawTask> {
        let mut removed = None;
        if let Some(pos) = raw.inbox.iter().position(|t| t.id == task_id) {
            removed = Some(raw.inbox.remove(pos));
        }
        for f in &mut raw.folders {
            for p in &mut f.projects {
                if let Some(pos) = p.tasks.iter().position(|t| t.id == task_id) {
                    removed = Some(p.tasks.remove(pos));
                }
            }
        }
        removed
    }

    fn upsert_project_in_raw<'a>(
        raw: &'a mut RawRealm,
        folder_id: &str,
        shell: RawProject,
    ) -> Option<&'a mut RawProject> {
        let folder = raw.folders.iter_mut().find(|f| f.id == folder_id)?;
        if let Some(pos) = folder.projects.iter().position(|p| p.id == shell.id) {
            let existing = &mut folder.projects[pos];
            existing.name = shell.name;
            existing.note = shell.note;
            existing.kind = shell.kind;
            existing.status = shell.status;
            existing.is_single_action_list = shell.is_single_action_list;
            existing.updated_at = shell.updated_at;
            existing.last_reviewed_at = shell.last_reviewed_at;
            existing.completed_at = shell.completed_at;
            return Some(&mut folder.projects[pos]);
        }
        folder.projects.push(shell);
        folder.projects.last_mut()
    }

    pub async fn get_status(&self, mode: &str, force: bool) -> OmniFocusStatus {
        if !force {
            let c = self.cache.lock().unwrap();
            if let Some((ref st, ts)) = c.cached_status {
                if st.mode == mode && ts.elapsed() < Duration::from_secs(30) {
                    let mut cloned = st.clone();
                    if c.last_synced_at.is_some() {
                        cloned.last_synced_at = c.last_synced_at.clone();
                    }
                    return cloned;
                }
            }
        }

        let last_synced = self.cache.lock().unwrap().last_synced_at.clone();
        let app_path = match find_omnifocus_app_path() {
            Some(p) => p,
            None => {
                let st = OmniFocusStatus {
                    installed: false,
                    running: false,
                    pro_available: false,
                    app_path: None,
                    version: None,
                    mode: mode.to_string(),
                    last_synced_at: last_synced,
                    available_folders: None,
                    error: None,
                };
                self.cache.lock().unwrap().cached_status = Some((st.clone(), Instant::now()));
                return st;
            }
        };

        let version = Command::new("defaults")
            .args([
                "read",
                &format!("{}/Contents/Info", app_path),
                "CFBundleShortVersionString",
            ])
            .output()
            .await
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());

        let running = Command::new("pgrep")
            .args(["-x", "OmniFocus"])
            .output()
            .await
            .map(|o| o.status.success())
            .unwrap_or(false);

        let mut pro_available = false;
        let mut available_folders = None;
        let mut error = None;

        if running {
            #[derive(Deserialize)]
            struct Probe {
                ok: bool,
                folders: Vec<String>,
            }
            match run_jxa::<Probe>(
                r#"
                const app = Application("OmniFocus");
                const doc = app.defaultDocument();
                const folders = doc.folders.name();
                JSON.stringify({ ok: true, folders });
                "#,
            )
            .await
            {
                Ok(p) => {
                    pro_available = p.ok;
                    available_folders = Some(p.folders);
                }
                Err(e) => {
                    error = Some(e);
                }
            }
        }

        let st = OmniFocusStatus {
            installed: true,
            running,
            pro_available,
            app_path: Some(app_path),
            version,
            mode: mode.to_string(),
            last_synced_at: last_synced,
            available_folders,
            error,
        };
        self.cache.lock().unwrap().cached_status = Some((st.clone(), Instant::now()));
        st
    }

    pub async fn initialize_realm(
        &self,
        region_names: Vec<String>,
    ) -> Result<(Vec<String>, Vec<String>), String> {
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct InitRes {
            created_folders: Vec<String>,
            created_tags: Vec<String>,
            raw_realm: RawRealm,
        }

        let body = format!(
            r#"
            {}
            const existingFolders = folders.map(f => f.name);
            const createdFolders = [];
            for (const name of input.regionNames) {{
              if (!existingFolders.includes(name)) {{
                new Folder(name, library.ending);
                createdFolders.push(name);
              }}
            }}
            const createdTags = [];
            for (const tName of input.tags) {{
              if (!flattenedTags.byName(tName)) {{
                new Tag(tName);
                createdTags.push(tName);
              }}
            }}
            return JSON.stringify({{ createdFolders, createdTags, rawRealm: readRawRealm() }});
            "#,
            omni_read_realm_fn()
        );

        let res: InitRes = run_omni_auto(
            &body,
            json!({ "regionNames": region_names, "tags": DEFAULT_GTD_TAGS }),
        )
        .await?;
        self.cache_raw_realm(res.raw_realm);
        self.invalidate_status();
        Ok((res.created_folders, res.created_tags))
    }

    pub fn map_raw_to_realm(
        &self,
        raw: &RawRealm,
        meta: &MapSidecarMeta,
    ) -> (Vec<Region>, Vec<Landmark>, Vec<Quest>) {
        let defaults = create_default_regions();
        let mut regions = Vec::new();
        let mut landmarks = Vec::new();
        let mut quests = Vec::new();

        let extra_slots = [
            ("slot-1", 248.0, 178.0, "#0d9488", "#0f766e"),
            ("slot-2", 548.0, 422.0, "#d97706", "#b45309"),
            ("slot-3", 1020.0, 405.0, "#db2777", "#be185d"),
            ("slot-4", 888.0, 682.0, "#0284c7", "#0369a1"),
            ("slot-5", 295.0, 384.0, "#65a30d", "#4d7c0f"),
        ];
        let mut next_extra = 0usize;

        let icon_pool = [
            "cottage", "gazebo", "workshop", "signpost", "keep", "hearth", "bridge", "watchtower",
            "library", "garden",
        ];

        let map_energy = |tags: &[String]| -> Option<String> {
            if tags.iter().any(|t| t.to_lowercase().contains("low energy")) {
                return Some("low".into());
            }
            if tags.iter().any(|t| {
                let l = t.to_lowercase();
                l.contains("deep focus") || l.contains("high energy")
            }) {
                return Some("high".into());
            }
            None
        };

        let mut claimed_slots: HashSet<String> = HashSet::new();
        for f in &raw.folders {
            if let Some(rc) = meta.region_coords.get(&f.id) {
                if let Some(ref sid) = rc.slot_id {
                    claimed_slots.insert(sid.clone());
                }
            }
        }

        let mut claimed_core_ids: HashSet<String> = HashSet::new();

        for (idx, folder) in raw.folders.iter().enumerate() {
            let mapped_region_id = meta.settings.folder_mapping.iter().find_map(|(reg_id, of_name)| {
                if !of_name.is_empty() && of_name.eq_ignore_ascii_case(&folder.name) {
                    Some(reg_id.clone())
                } else {
                    None
                }
            });

            let matched_default = mapped_region_id
                .as_deref()
                .and_then(|rid| defaults.iter().find(|d| d.id == rid))
                .or_else(|| {
                    defaults
                        .iter()
                        .find(|d| d.name.eq_ignore_ascii_case(&folder.name))
                })
                .filter(|d| !claimed_core_ids.contains(&d.id))
                .or_else(|| {
                    // Auto-assign unclaimed core territories if user has no explicit mapping yet
                    if meta.settings.folder_mapping.is_empty() {
                        defaults.iter().find(|d| !claimed_core_ids.contains(&d.id))
                    } else {
                        None
                    }
                });

            let (theme, slot_id, cx, cy, tint, accent) = if let Some(def) = matched_default {
                claimed_core_ids.insert(def.id.clone());
                (
                    def.theme.clone(),
                    None,
                    def.cx,
                    def.cy,
                    def.tint.clone(),
                    def.accent.clone(),
                )
            } else {
                let saved_slot = meta
                    .region_coords
                    .get(&folder.id)
                    .and_then(|c| c.slot_id.as_deref());
                let extra = saved_slot
                    .and_then(|sid| extra_slots.iter().find(|s| s.0 == sid))
                    .or_else(|| extra_slots.iter().find(|s| !claimed_slots.contains(s.0)))
                    .unwrap_or_else(|| {
                        let pick = &extra_slots[next_extra % extra_slots.len()];
                        next_extra += 1;
                        pick
                    });
                claimed_slots.insert(extra.0.to_string());
                (
                    "custom".to_string(),
                    Some(extra.0.to_string()),
                    extra.1,
                    extra.2,
                    extra.3.to_string(),
                    extra.4.to_string(),
                )
            };

            let mut review_dates: Vec<String> = folder
                .projects
                .iter()
                .filter_map(|p| p.last_reviewed_at.clone())
                .collect();
            review_dates.sort();

            regions.push(Region {
                id: folder.id.clone(),
                omni_focus_id: Some(folder.id.clone()),
                name: folder.name.clone(),
                theme,
                slot_id,
                cx,
                cy,
                tint,
                accent,
                order: idx,
                last_reviewed_at: review_dates.last().cloned(),
            });

            let mut active_idx = 0usize;
            let mut someday_idx = 0usize;

            for proj in &folder.projects {
                if proj.status == "dropped" {
                    continue;
                }
                if proj.is_single_action_list {
                    if proj.status == "completed" {
                        continue;
                    }
                    let is_sal_someday = proj.status == "someday";
                    for t in &proj.tasks {
                        quests.push(Quest {
                            id: t.id.clone(),
                            omni_focus_id: t.omni_focus_id.clone(),
                            landmark_id: None,
                            region_id: Some(folder.id.clone()),
                            title: t.title.clone(),
                            note: if t.note.is_empty() { None } else { Some(t.note.clone()) },
                            status: t.status.clone(),
                            flagged: t.flagged,
                            waiting: t.waiting,
                            waiting_for: None,
                            waiting_since: None,
                            someday: is_sal_someday || t.someday,
                            repeating: t.repeating,
                            repeat_summary: t.repeat_summary.clone(),
                            due_date: t.due_date.clone(),
                            defer_date: t.defer_date.clone(),
                            estimated_minutes: t.estimated_minutes,
                            energy: map_energy(&t.tags),
                            tags: t.tags.clone(),
                            order: t.order,
                            created_at: t.created_at.clone(),
                            updated_at: t.updated_at.clone(),
                            completed_at: t.completed_at.clone(),
                        });
                    }
                    continue;
                }

                let saved_lm = meta.landmark_layout.get(&proj.id);
                let (x, y) = if let Some((sx, sy)) = saved_lm.and_then(|s| s.x.zip(s.y)) {
                    (sx, sy)
                } else if proj.status == "someday" {
                    let coords = (
                        1110.0 + ((someday_idx % 3) as f64) * 85.0,
                        665.0 + ((someday_idx / 3) as f64) * 72.0,
                    );
                    someday_idx += 1;
                    coords
                } else {
                    let angle = (active_idx as f64 * 1.9 + 0.6) % (std::f64::consts::PI * 2.0);
                    let radius = 58.0 + ((active_idx % 3) as f64) * 28.0;
                    let coords = (
                        (cx + angle.cos() * radius).clamp(170.0, 1260.0).round(),
                        (cy + angle.sin() * (radius * 0.72)).clamp(145.0, 690.0).round(),
                    );
                    active_idx += 1;
                    coords
                };

                landmarks.push(Landmark {
                    id: proj.id.clone(),
                    omni_focus_id: Some(proj.id.clone()),
                    region_id: folder.id.clone(),
                    name: proj.name.clone(),
                    outcome: saved_lm.and_then(|s| s.outcome.clone()),
                    note: if proj.note.is_empty() { None } else { Some(proj.note.clone()) },
                    icon: saved_lm
                        .and_then(|s| s.icon.clone())
                        .unwrap_or_else(|| icon_pool[(idx * 2 + active_idx) % icon_pool.len()].into()),
                    kind: proj.kind.clone(),
                    status: proj.status.clone(),
                    x,
                    y,
                    created_at: proj.created_at.clone(),
                    updated_at: proj.updated_at.clone(),
                    last_reviewed_at: proj.last_reviewed_at.clone(),
                    completed_at: proj.completed_at.clone(),
                    last_flourished_at: saved_lm.and_then(|s| s.last_flourished_at.clone()),
                });

                for t in &proj.tasks {
                    quests.push(Quest {
                        id: t.id.clone(),
                        omni_focus_id: t.omni_focus_id.clone(),
                        landmark_id: t.landmark_id.clone(),
                        region_id: t.region_id.clone(),
                        title: t.title.clone(),
                        note: if t.note.is_empty() { None } else { Some(t.note.clone()) },
                        status: t.status.clone(),
                        flagged: t.flagged,
                        waiting: t.waiting,
                        waiting_for: None,
                        waiting_since: None,
                        someday: t.someday,
                        repeating: t.repeating,
                        repeat_summary: t.repeat_summary.clone(),
                        due_date: t.due_date.clone(),
                        defer_date: t.defer_date.clone(),
                        estimated_minutes: t.estimated_minutes,
                        energy: map_energy(&t.tags),
                        tags: t.tags.clone(),
                        order: t.order,
                        created_at: t.created_at.clone(),
                        updated_at: t.updated_at.clone(),
                        completed_at: t.completed_at.clone(),
                    });
                }
            }
        }

        for t in &raw.inbox {
            quests.push(Quest {
                id: t.id.clone(),
                omni_focus_id: t.omni_focus_id.clone(),
                landmark_id: None,
                region_id: None,
                title: t.title.clone(),
                note: if t.note.is_empty() { None } else { Some(t.note.clone()) },
                status: t.status.clone(),
                flagged: t.flagged,
                waiting: t.waiting,
                waiting_for: None,
                waiting_since: None,
                someday: t.someday,
                repeating: t.repeating,
                repeat_summary: t.repeat_summary.clone(),
                due_date: t.due_date.clone(),
                defer_date: t.defer_date.clone(),
                estimated_minutes: t.estimated_minutes,
                energy: map_energy(&t.tags),
                tags: t.tags.clone(),
                order: t.order,
                created_at: t.created_at.clone(),
                updated_at: t.updated_at.clone(),
                completed_at: t.completed_at.clone(),
            });
        }

        (regions, landmarks, quests)
    }

    pub async fn fetch_raw_realm(&self, allow_cached_ms: Option<u64>) -> Result<RawRealm, String> {
        {
            let mut c = self.cache.lock().unwrap();
            if let Some((raw, ts)) = c.fresh_raw_realm.take() {
                if ts.elapsed() < Duration::from_secs(5) {
                    return Ok(raw);
                }
            }
            if let Some(ms) = allow_cached_ms {
                if let Some((ref raw, ts)) = c.last_known_raw_realm {
                    if ts.elapsed() < Duration::from_millis(ms) {
                        return Ok(raw.clone());
                    }
                }
            }
        }

        let body = format!(
            "{}\nreturn JSON.stringify(readRawRealm());",
            omni_read_realm_fn()
        );
        let raw: RawRealm = run_omni_auto(&body, json!({})).await?;
        {
            let mut c = self.cache.lock().unwrap();
            c.last_known_raw_realm = Some((raw.clone(), Instant::now()));
            c.last_synced_at = Some(Utc::now().to_rfc3339());
        }
        Ok(raw)
    }

    pub async fn capture_inbox(
        &self,
        title: &str,
        note: Option<String>,
        extra: Option<AddQuestInput>,
    ) -> Result<String, String> {
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        struct Res {
            id: String,
            task: RawTask,
        }
        let body = format!(
            r#"
            {}
            const task = new Task(input.title, inbox.ending);
            if (input.note) task.note = input.note;
            task.flagged = Boolean(input.flagged);
            if (input.estimatedMinutes) task.estimatedMinutes = input.estimatedMinutes;
            if (input.dueDate) task.dueDate = new Date(input.dueDate);
            applyExtraTags(task, input.tags, input.waiting, input.energy);
            const mapped = mapTask(task, null, null, 9999);
            return JSON.stringify({{ id: mapped.id, task: mapped }});
            "#,
            OMNI_CORE_HELPERS
        );
        let payload = if let Some(ex) = extra {
            json!({
                "title": title,
                "note": note.or(ex.note),
                "flagged": ex.flagged,
                "waiting": ex.waiting,
                "dueDate": ex.due_date,
                "estimatedMinutes": ex.estimated_minutes,
                "energy": ex.energy,
                "tags": ex.tags,
            })
        } else {
            json!({ "title": title, "note": note })
        };
        let mut res: Res = run_omni_auto(&body, payload).await?;
        self.patch_cached_realm(|raw| {
            res.task.order = raw.inbox.len() as i64;
            raw.inbox.push(res.task);
        });
        Ok(res.id)
    }

    pub async fn complete_task(&self, task_id: &str) -> Result<(), String> {
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Res {
            completed_at: String,
        }
        let res: Res = run_omni_auto(
            r#"
            const task = Task.byIdentifier(input.taskId);
            if (!task) throw new Error("Task not found in OmniFocus");
            task.markComplete();
            return JSON.stringify({ ok: true, completedAt: new Date().toISOString() });
            "#,
            json!({ "taskId": task_id }),
        )
        .await?;
        self.patch_cached_realm(|raw| {
            if let Some(pos) = raw.inbox.iter().position(|t| t.id == task_id) {
                raw.inbox.remove(pos);
                return;
            }
            for f in &mut raw.folders {
                for p in &mut f.projects {
                    if let Some(t) = p.tasks.iter_mut().find(|x| x.id == task_id) {
                        t.status = "completed".into();
                        t.flagged = false;
                        t.completed_at = Some(res.completed_at.clone());
                        t.updated_at = res.completed_at.clone();
                        return;
                    }
                }
            }
        });
        Ok(())
    }

    pub async fn drop_task(&self, task_id: &str) -> Result<(), String> {
        let _guard = self.write_lock.lock().await;
        let _: Value = run_omni_auto(
            r#"
            const task = Task.byIdentifier(input.taskId);
            if (!task) throw new Error("Task not found in OmniFocus");
            task.drop(false);
            return JSON.stringify({ ok: true });
            "#,
            json!({ "taskId": task_id }),
        )
        .await?;
        self.patch_cached_realm(|raw| {
            Self::remove_task_from_raw(raw, task_id);
        });
        Ok(())
    }

    pub async fn defer_task(&self, task_id: &str, defer_date_iso: &str) -> Result<(), String> {
        let _guard = self.write_lock.lock().await;
        let _: Value = run_omni_auto(
            r#"
            const task = Task.byIdentifier(input.taskId);
            if (!task) throw new Error("Task not found in OmniFocus");
            task.deferDate = new Date(input.deferDateIso);
            task.flagged = false;
            if (Tag.forecastTag) task.removeTag(Tag.forecastTag);
            return JSON.stringify({ ok: true });
            "#,
            json!({ "taskId": task_id, "deferDateIso": defer_date_iso }),
        )
        .await?;
        let now = Utc::now().to_rfc3339();
        self.patch_cached_realm(|raw| {
            let apply = |t: &mut RawTask| {
                t.defer_date = Some(defer_date_iso.to_string());
                t.flagged = false;
                t.updated_at = now.clone();
            };
            if let Some(t) = raw.inbox.iter_mut().find(|x| x.id == task_id) {
                apply(t);
                return;
            }
            for f in &mut raw.folders {
                for p in &mut f.projects {
                    if let Some(t) = p.tasks.iter_mut().find(|x| x.id == task_id) {
                        apply(t);
                        return;
                    }
                }
            }
        });
        Ok(())
    }

    pub async fn update_task(&self, task_id: &str, patch: UpdateQuestPatch) -> Result<(), String> {
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Res {
            task: RawTask,
            folder_id: Option<String>,
            project_shell: Option<RawProject>,
        }
        let body = format!(
            r#"
            {}
            const task = Task.byIdentifier(input.taskId);
            if (!task) throw new Error("Task not found in OmniFocus");
            const p = input.patch || {{}};

            if (p.title !== undefined && p.title !== null) task.name = p.title;
            if (p.note !== undefined && p.note !== null) task.note = p.note;
            if (p.dueDate !== undefined) task.dueDate = p.dueDate ? new Date(p.dueDate) : null;
            if (p.deferDate !== undefined) task.deferDate = p.deferDate ? new Date(p.deferDate) : null;
            if (p.estimatedMinutes !== undefined) task.estimatedMinutes = p.estimatedMinutes || 0;

            if (Array.isArray(p.tags)) {{
              let tagList = p.tags.slice();
              if (p.waiting === true && !tagList.some(t => t.toLowerCase() === "waiting")) tagList.push("Waiting");
              else if (p.waiting === false) tagList = tagList.filter(t => t.toLowerCase() !== "waiting");
              if (p.energy !== undefined) {{
                tagList = tagList.filter(t => {{
                  const l = t.toLowerCase();
                  return l !== "low energy" && l !== "deep focus" && l !== "high energy";
                }});
                if (p.energy === "low") tagList.push("Low Energy");
                else if (p.energy === "high") tagList.push("Deep Focus");
              }}
              const finalSet = new Set(tagList);
              for (const cur of task.tags.slice()) {{
                if (!finalSet.has(cur.name)) task.removeTag(cur);
              }}
              const currentNames = new Set(task.tags.map(t => t.name));
              for (const tName of finalSet) {{
                if (!currentNames.has(tName)) {{
                  const tg = ensureTag(tName);
                  if (tg) task.addTag(tg);
                }}
              }}
            }} else {{
              if (p.waiting !== undefined && p.waiting !== null) {{
                if (p.waiting) {{
                  const wt = ensureTag("Waiting");
                  if (wt) task.addTag(wt);
                }} else {{
                  for (const cur of task.tags.slice()) {{
                    if (cur.name.toLowerCase() === "waiting") task.removeTag(cur);
                  }}
                }}
              }}
              if (p.energy !== undefined) {{
                for (const cur of task.tags.slice()) {{
                  const l = cur.name.toLowerCase();
                  if (l === "low energy" || l === "deep focus" || l === "high energy") task.removeTag(cur);
                }}
                if (p.energy === "low") {{
                  const et = ensureTag("Low Energy");
                  if (et) task.addTag(et);
                }} else if (p.energy === "high") {{
                  const et = ensureTag("Deep Focus");
                  if (et) task.addTag(et);
                }}
              }}
            }}

            if (p.flagged !== undefined && p.flagged !== null) {{
              task.flagged = Boolean(p.flagged);
              if (Tag.forecastTag) {{
                if (p.flagged) task.addTag(Tag.forecastTag);
                else task.removeTag(Tag.forecastTag);
              }}
            }}

            let targetProj = null;
            if (p.landmarkId) {{
              targetProj = Project.byIdentifier(p.landmarkId);
            }} else if (p.landmarkId === null && p.regionId) {{
              const folder = Folder.byIdentifier(p.regionId);
              if (folder) targetProj = findOrCreateSal(folder);
            }}

            if (targetProj) {{
              const curProjId = task.containingProject ? task.containingProject.id.primaryKey : null;
              if (task.inInbox || curProjId !== targetProj.id.primaryKey) {{
                moveTasks([task], targetProj.ending);
              }}
            }}

            const finalProj = task.containingProject;
            let topFolder = finalProj ? finalProj.parentFolder : null;
            while (topFolder && topFolder.parent) topFolder = topFolder.parent;
            const folderId = topFolder ? topFolder.id.primaryKey : (p.regionId || null);
            const projShell = (finalProj && folderId) ? mapProjectShell(finalProj, folderId) : null;
            const landmarkId = projShell ? (projShell.isSingleActionList ? null : projShell.id) : null;
            const mapped = mapTask(task, landmarkId, projShell ? folderId : null, 0);
            return JSON.stringify({{ task: mapped, folderId, projectShell: projShell }});
            "#,
            OMNI_CORE_HELPERS
        );

        let mut patch_map = serde_json::Map::new();
        if let Some(v) = patch.title { patch_map.insert("title".into(), json!(v)); }
        if let Some(v) = patch.note { patch_map.insert("note".into(), json!(v)); }
        if let Some(v) = patch.flagged { patch_map.insert("flagged".into(), json!(v)); }
        if let Some(v) = patch.waiting { patch_map.insert("waiting".into(), json!(v)); }
        if let Some(v) = patch.due_date { patch_map.insert("dueDate".into(), json!(v)); }
        if let Some(v) = patch.defer_date { patch_map.insert("deferDate".into(), json!(v)); }
        if let Some(v) = patch.estimated_minutes { patch_map.insert("estimatedMinutes".into(), json!(v)); }
        if let Some(v) = patch.energy { patch_map.insert("energy".into(), json!(v)); }
        if let Some(v) = patch.tags { patch_map.insert("tags".into(), json!(v)); }
        if let Some(v) = patch.landmark_id { patch_map.insert("landmarkId".into(), json!(v)); }
        if let Some(v) = patch.region_id { patch_map.insert("regionId".into(), json!(v)); }

        let mut res: Res = run_omni_auto(&body, json!({ "taskId": task_id, "patch": patch_map })).await?;
        self.patch_cached_realm(|raw| {
            let prev = Self::remove_task_from_raw(raw, task_id);
            if let (Some(fid), Some(shell)) = (res.folder_id, res.project_shell) {
                if let Some(proj) = Self::upsert_project_in_raw(raw, &fid, shell) {
                    res.task.order = proj.tasks.len() as i64;
                    proj.tasks.push(res.task);
                }
            } else {
                res.task.order = prev.map(|p| p.order).unwrap_or(raw.inbox.len() as i64);
                raw.inbox.push(res.task);
            }
        });
        Ok(())
    }

    pub async fn reorder_task(&self, input: ReorderQuestInput) -> Result<(), String> {
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Res {
            folder_id: Option<String>,
            project_shell: Option<RawProject>,
            task: RawTask,
        }
        let body = format!(
            r#"
            {}
            const task = Task.byIdentifier(input.questId);
            if (!task) throw new Error("Task not found in OmniFocus");
            let targetProj = null;
            if (input.targetLandmarkId) {{
              targetProj = Project.byIdentifier(input.targetLandmarkId);
            }} else if (input.targetRegionId) {{
              const folder = Folder.byIdentifier(input.targetRegionId);
              if (folder) targetProj = findOrCreateSal(folder);
            }}
            if (!targetProj) throw new Error("Target project or region could not be resolved");

            const activeSiblings = targetProj.tasks.filter(
              t => !t.completed && t.taskStatus !== Task.Status.Dropped && t.id.primaryKey !== input.questId
            );
            const idx = typeof input.targetIndex === "number" ? input.targetIndex : activeSiblings.length;
            if (idx >= 0 && idx < activeSiblings.length) {{
              moveTasks([task], activeSiblings[idx].before);
            }} else {{
              moveTasks([task], targetProj.ending);
            }}
            let topFolder = targetProj.parentFolder;
            while (topFolder && topFolder.parent) topFolder = topFolder.parent;
            const folderId = topFolder ? topFolder.id.primaryKey : input.targetRegionId;
            const projShell = folderId ? mapProjectShell(targetProj, folderId) : null;
            const landmarkId = projShell ? (projShell.isSingleActionList ? null : projShell.id) : null;
            const mapped = mapTask(task, landmarkId, folderId, idx);
            return JSON.stringify({{ folderId, projectShell: projShell, task: mapped }});
            "#,
            OMNI_CORE_HELPERS
        );
        let target_idx = input.target_index;
        let qid = input.quest_id.clone();
        let res: Res = run_omni_auto(&body, serde_json::to_value(input).unwrap()).await?;
        self.patch_cached_realm(|raw| {
            Self::remove_task_from_raw(raw, &qid);
            if let (Some(fid), Some(shell)) = (res.folder_id, res.project_shell) {
                if let Some(proj) = Self::upsert_project_in_raw(raw, &fid, shell) {
                    let pos = target_idx.min(proj.tasks.len());
                    proj.tasks.insert(pos, res.task);
                    for (i, t) in proj.tasks.iter_mut().enumerate() {
                        t.order = i as i64;
                    }
                }
            }
        });
        Ok(())
    }

    pub async fn chain_task_after(
        &self,
        quest_id: &str,
        after_quest_id: &str,
    ) -> Result<(String, bool, bool), String> {
        if quest_id == after_quest_id {
            return Err("Cannot chain a task after itself".into());
        }
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Res {
            project_name: String,
            created_project: bool,
            switched_to_sequential: bool,
            folder_id: Option<String>,
            project_shell: Option<RawProject>,
            after_task: RawTask,
            moved_task: RawTask,
        }
        let body = format!(
            r#"
            {}
            const task = Task.byIdentifier(input.questId);
            const afterTask = Task.byIdentifier(input.afterQuestId);
            if (!task || !afterTask) throw new Error("Task not found in OmniFocus");

            const cp = afterTask.containingProject;
            const isSal = !cp || Boolean(cp.containsSingletonActions) || (cp.name || "").toLowerCase() === "single actions";
            let targetProj = null;
            let createdProject = false;
            let switchedToSequential = false;

            if (isSal) {{
              let folder = cp ? cp.parentFolder : null;
              while (folder && folder.parent) folder = folder.parent;
              if (!folder) folder = folders.find(f => f.status === Folder.Status.Active) || folders[0];
              if (!folder) throw new Error("No OmniFocus folder available for new sequential project");
              targetProj = new Project(afterTask.name || "Sequential Chain", folder.ending);
              targetProj.sequential = true;
              moveTasks([afterTask, task], targetProj.ending);
              createdProject = true;
            }} else {{
              targetProj = cp;
              if (!targetProj.sequential) {{
                targetProj.sequential = true;
                switchedToSequential = true;
              }}
              moveTasks([task], afterTask.after);
            }}

            let topFolder = targetProj.parentFolder;
            while (topFolder && topFolder.parent) topFolder = topFolder.parent;
            const folderId = topFolder ? topFolder.id.primaryKey : null;
            const shell = folderId ? mapProjectShell(targetProj, folderId) : null;
            const afterIdx = targetProj.tasks.findIndex(t => t.id.primaryKey === afterTask.id.primaryKey);
            const movedIdx = targetProj.tasks.findIndex(t => t.id.primaryKey === task.id.primaryKey);

            return JSON.stringify({{
              projectName: targetProj.name || "Untitled Project",
              createdProject,
              switchedToSequential,
              folderId,
              projectShell: shell,
              afterTask: mapTask(afterTask, targetProj.id.primaryKey, folderId, Math.max(0, afterIdx)),
              movedTask: mapTask(task, targetProj.id.primaryKey, folderId, Math.max(0, movedIdx)),
            }});
            "#,
            OMNI_CORE_HELPERS
        );

        let res: Res = run_omni_auto(
            &body,
            json!({ "questId": quest_id, "afterQuestId": after_quest_id }),
        )
        .await?;

        let project_name = res.project_name.clone();
        let created_project = res.created_project;
        let switched_to_sequential = res.switched_to_sequential;

        self.patch_cached_realm(|raw| {
            Self::remove_task_from_raw(raw, quest_id);
            if created_project {
                Self::remove_task_from_raw(raw, after_quest_id);
            }
            if let (Some(fid), Some(shell)) = (res.folder_id, res.project_shell) {
                if let Some(proj) = Self::upsert_project_in_raw(raw, &fid, shell) {
                    if created_project {
                        proj.tasks.push(res.after_task);
                        proj.tasks.push(res.moved_task);
                    } else {
                        let insert_pos = proj
                            .tasks
                            .iter()
                            .position(|t| t.id == after_quest_id)
                            .map(|p| p + 1)
                            .unwrap_or(proj.tasks.len());
                        proj.tasks.insert(insert_pos, res.moved_task);
                    }
                    for (i, t) in proj.tasks.iter_mut().enumerate() {
                        t.order = i as i64;
                    }
                }
            }
        });

        Ok((project_name, created_project, switched_to_sequential))
    }

    pub async fn unstick_task(
        &self,
        quest_id: &str,
        input: UnstickQuestInput,
    ) -> Result<Option<String>, String> {
        let clean_steps: Vec<String> = input
            .steps
            .into_iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        if clean_steps.is_empty() {
            return Err("At least one step required".into());
        }
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Res {
            landmark_id: Option<String>,
            folder_id: Option<String>,
            project_shell: Option<RawProject>,
            created_tasks: Vec<RawTask>,
        }
        let body = format!(
            r#"
            {}
            const task = Task.byIdentifier(input.questId);
            if (!task) throw new Error("Task not found in OmniFocus");
            const wasFlagged = Boolean(task.flagged);
            const origName = task.name || "Untitled";
            let targetProj = null;
            const cp = task.containingProject;
            if (cp && !cp.containsSingletonActions && (cp.name || "").toLowerCase() !== "single actions") {{
              targetProj = cp;
              targetProj.sequential = true;
            }} else {{
              let folder = cp ? cp.parentFolder : null;
              if (!folder) folder = folders.find(f => f.status === Folder.Status.Active) || folders[0];
              if (!folder) throw new Error("No OmniFocus folder available for new project");
              const projName = (input.newProjectName && input.newProjectName.trim()) || origName;
              targetProj = new Project(projName, folder.ending);
              targetProj.sequential = true;
              if (input.outcome) targetProj.note = "Done: " + input.outcome;
            }}
            const quickWinTag = ensureTag("Quick Win");
            const lowEnergyTag = ensureTag("Low Energy");
            let topFolder = targetProj.parentFolder;
            while (topFolder && topFolder.parent) topFolder = topFolder.parent;
            const folderId = topFolder ? topFolder.id.primaryKey : null;
            const projShell = folderId ? mapProjectShell(targetProj, folderId) : null;
            const createdTasks = [];
            input.steps.forEach((stepTitle, idx) => {{
              const micro = new Task(stepTitle, targetProj.ending);
              micro.flagged = idx === 0 && wasFlagged;
              micro.estimatedMinutes = idx === 0 ? 5 : 15;
              if (idx === 0) {{
                if (quickWinTag) micro.addTag(quickWinTag);
                if (lowEnergyTag) micro.addTag(lowEnergyTag);
              }}
              createdTasks.push(mapTask(micro, targetProj.id.primaryKey, folderId, idx));
            }});
            task.drop(false);
            return JSON.stringify({{ landmarkId: targetProj.id.primaryKey, folderId, projectShell: projShell, createdTasks }});
            "#,
            OMNI_CORE_HELPERS
        );
        let res: Res = run_omni_auto(
            &body,
            json!({
                "questId": quest_id,
                "steps": clean_steps,
                "newProjectName": input.new_project_name,
                "outcome": input.outcome,
            }),
        )
        .await?;
        let lm_id = res.landmark_id.clone();
        self.patch_cached_realm(|raw| {
            Self::remove_task_from_raw(raw, quest_id);
            if let (Some(fid), Some(shell)) = (res.folder_id, res.project_shell) {
                if let Some(proj) = Self::upsert_project_in_raw(raw, &fid, shell) {
                    for mut ct in res.created_tasks {
                        ct.order = proj.tasks.len() as i64;
                        proj.tasks.push(ct);
                    }
                }
            }
        });
        Ok(lm_id)
    }

    pub async fn add_single_action_to_folder(&self, input: AddQuestInput) -> Result<String, String> {
        let region_id = input
            .region_id
            .clone()
            .ok_or_else(|| "regionId required".to_string())?;
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Res {
            id: String,
            task: RawTask,
            project_shell: RawProject,
        }
        let body = format!(
            r#"
            {}
            const folder = Folder.byIdentifier(input.regionId);
            if (!folder) throw new Error("Folder not found in OmniFocus");
            const sal = findOrCreateSal(folder);
            const task = new Task(input.title, sal.ending);
            if (input.note) task.note = input.note;
            task.flagged = Boolean(input.flagged);
            if (input.estimatedMinutes) task.estimatedMinutes = input.estimatedMinutes;
            if (input.dueDate) task.dueDate = new Date(input.dueDate);
            applyExtraTags(task, input.tags, input.waiting, input.energy);
            const shell = mapProjectShell(sal, input.regionId);
            const mapped = mapTask(task, null, input.regionId, 9999);
            return JSON.stringify({{ id: mapped.id, task: mapped, projectShell: shell }});
            "#,
            OMNI_CORE_HELPERS
        );
        let mut res: Res = run_omni_auto(&body, serde_json::to_value(input).unwrap()).await?;
        self.patch_cached_realm(|raw| {
            if let Some(proj) = Self::upsert_project_in_raw(raw, &region_id, res.project_shell) {
                res.task.order = proj.tasks.len() as i64;
                proj.tasks.push(res.task);
            }
        });
        Ok(res.id)
    }

    pub async fn add_task_to_project(&self, input: AddQuestInput) -> Result<String, String> {
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Res {
            id: String,
            task: RawTask,
            folder_id: Option<String>,
            project_shell: Option<RawProject>,
        }
        let body = format!(
            r#"
            {}
            const proj = Project.byIdentifier(input.landmarkId);
            if (!proj) throw new Error("Project not found in OmniFocus");
            const task = new Task(input.title, proj.ending);
            if (input.note) task.note = input.note;
            task.flagged = Boolean(input.flagged);
            if (input.estimatedMinutes) task.estimatedMinutes = input.estimatedMinutes;
            if (input.dueDate) task.dueDate = new Date(input.dueDate);
            applyExtraTags(task, input.tags, input.waiting, input.energy);
            let topFolder = proj.parentFolder;
            while (topFolder && topFolder.parent) topFolder = topFolder.parent;
            const folderId = topFolder ? topFolder.id.primaryKey : null;
            const shell = folderId ? mapProjectShell(proj, folderId) : null;
            const mapped = mapTask(task, proj.id.primaryKey, folderId, 9999);
            return JSON.stringify({{ id: mapped.id, task: mapped, folderId, projectShell: shell }});
            "#,
            OMNI_CORE_HELPERS
        );
        let mut res: Res = run_omni_auto(&body, serde_json::to_value(input).unwrap()).await?;
        self.patch_cached_realm(|raw| {
            if let (Some(fid), Some(shell)) = (res.folder_id, res.project_shell) {
                if let Some(proj) = Self::upsert_project_in_raw(raw, &fid, shell) {
                    res.task.order = proj.tasks.len() as i64;
                    proj.tasks.push(res.task);
                }
            }
        });
        Ok(res.id)
    }

    pub async fn create_project(&self, input: &CreateLandmarkInput) -> Result<String, String> {
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Res {
            id: String,
            project_shell: RawProject,
        }
        let body = format!(
            r#"
            {}
            const folder = Folder.byIdentifier(input.regionId);
            if (!folder) throw new Error("Folder not found in OmniFocus");
            const proj = new Project(input.name, folder.ending);
            if (input.note) proj.note = input.note;
            proj.sequential = input.kind === "sequential";
            if (input.status === "someday") proj.status = Project.Status.OnHold;
            if (input.sourceQuestId) {{
              const src = Task.byIdentifier(input.sourceQuestId);
              if (src) src.drop(false);
            }}
            const shell = mapProjectShell(proj, input.regionId);
            return JSON.stringify({{ id: shell.id, projectShell: shell }});
            "#,
            OMNI_CORE_HELPERS
        );
        let res: Res = run_omni_auto(
            &body,
            json!({
                "regionId": input.region_id,
                "name": input.name.trim(),
                "note": input.note,
                "kind": input.kind.as_deref().unwrap_or("sequential"),
                "status": if input.status.as_deref() == Some("someday") { "someday" } else { "active" },
                "sourceQuestId": input.source_quest_id,
            }),
        )
        .await?;
        let rid = input.region_id.clone();
        let src_q = input.source_quest_id.clone();
        self.patch_cached_realm(|raw| {
            if let Some(sq) = src_q {
                Self::remove_task_from_raw(raw, &sq);
            }
            Self::upsert_project_in_raw(raw, &rid, res.project_shell);
        });
        Ok(res.id)
    }

    pub async fn update_project(
        &self,
        project_id: &str,
        patch: &UpdateLandmarkPatch,
    ) -> Result<(), String> {
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Res {
            folder_id: Option<String>,
            project_shell: Option<RawProject>,
        }
        let body = format!(
            r#"
            {}
            const proj = Project.byIdentifier(input.projectId);
            if (!proj) throw new Error("Project not found in OmniFocus");
            const p = input.patch || {{}};
            if (p.name !== undefined && p.name !== null) proj.name = p.name;
            if (p.note !== undefined && p.note !== null) proj.note = p.note;
            if (p.kind !== undefined && p.kind !== null) proj.sequential = p.kind === "sequential";
            if (p.status === "completed") proj.markComplete();
            else if (p.status === "dropped") proj.status = Project.Status.Dropped;
            else if (p.status === "someday") proj.status = Project.Status.OnHold;
            else if (p.status === "active") proj.status = Project.Status.Active;
            let topFolder = proj.parentFolder;
            while (topFolder && topFolder.parent) topFolder = topFolder.parent;
            const folderId = topFolder ? topFolder.id.primaryKey : null;
            const shell = folderId ? mapProjectShell(proj, folderId) : null;
            return JSON.stringify({{ folderId, projectShell: shell }});
            "#,
            OMNI_CORE_HELPERS
        );
        let res: Res = run_omni_auto(&body, json!({ "projectId": project_id, "patch": patch })).await?;
        self.patch_cached_realm(|raw| {
            if let (Some(fid), Some(shell)) = (res.folder_id, res.project_shell) {
                Self::upsert_project_in_raw(raw, &fid, shell);
            }
        });
        Ok(())
    }

    pub async fn create_folder(&self, name: &str) -> Result<String, String> {
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        struct Res {
            id: String,
            name: String,
        }
        let res: Res = run_omni_auto(
            r#"
            const existing = folders.find(
              f => f.status === Folder.Status.Active && f.name.toLowerCase() === input.name.toLowerCase()
            );
            const folder = existing || new Folder(input.name, library.ending);
            return JSON.stringify({ id: folder.id.primaryKey, name: folder.name });
            "#,
            json!({ "name": name.trim() }),
        )
        .await?;
        let id = res.id.clone();
        self.patch_cached_realm(|raw| {
            if !raw.folders.iter().any(|f| f.id == res.id) {
                raw.folders.push(RawFolder {
                    id: res.id.clone(),
                    omni_focus_id: Some(res.id.clone()),
                    name: res.name,
                    order: raw.folders.len(),
                    projects: Vec::new(),
                });
            }
        });
        self.invalidate_status();
        Ok(id)
    }

    pub async fn rename_folder(&self, folder_id: &str, name: &str) -> Result<(), String> {
        let _guard = self.write_lock.lock().await;
        let _: Value = run_omni_auto(
            r#"
            const folder = Folder.byIdentifier(input.folderId);
            if (!folder) throw new Error("Folder not found in OmniFocus");
            folder.name = input.name;
            return JSON.stringify({ ok: true });
            "#,
            json!({ "folderId": folder_id, "name": name.trim() }),
        )
        .await?;
        self.patch_cached_realm(|raw| {
            if let Some(f) = raw.folders.iter_mut().find(|x| x.id == folder_id) {
                f.name = name.trim().to_string();
            }
        });
        self.invalidate_status();
        Ok(())
    }

    pub async fn hide_folder(&self, folder_id: &str) -> Result<(), String> {
        let _guard = self.write_lock.lock().await;
        let _: Value = run_omni_auto(
            r#"
            const folder = Folder.byIdentifier(input.folderId);
            if (!folder) throw new Error("Folder not found in OmniFocus");
            folder.status = Folder.Status.Dropped;
            return JSON.stringify({ ok: true });
            "#,
            json!({ "folderId": folder_id }),
        )
        .await?;
        self.patch_cached_realm(|raw| {
            raw.folders.retain(|x| x.id != folder_id);
        });
        self.invalidate_status();
        Ok(())
    }

    pub async fn mark_folder_reviewed(&self, folder_id: &str) -> Result<(), String> {
        let _guard = self.write_lock.lock().await;
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Res {
            reviewed_at: String,
        }
        let res: Res = run_omni_auto(
            r#"
            const folder = Folder.byIdentifier(input.folderId);
            if (!folder) throw new Error("Folder not found in OmniFocus");
            const now = new Date();
            for (const proj of folder.flattenedProjects) {
              if (proj.status === Project.Status.Active) proj.lastReviewDate = now;
            }
            return JSON.stringify({ reviewedAt: now.toISOString() });
            "#,
            json!({ "folderId": folder_id }),
        )
        .await?;
        self.patch_cached_realm(|raw| {
            if let Some(f) = raw.folders.iter_mut().find(|x| x.id == folder_id) {
                for p in &mut f.projects {
                    if p.status == "active" {
                        p.last_reviewed_at = Some(res.reviewed_at.clone());
                    }
                }
            }
        });
        Ok(())
    }
}
