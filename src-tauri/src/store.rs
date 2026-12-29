use chrono::{DateTime, Utc};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use uuid::Uuid;

use crate::seed::create_seed_data;
use crate::types::{
    AddQuestInput, ChronicleEntry, CreateLandmarkInput, Landmark, MapSidecarMeta, PersistedRealm,
    Quest, RealmSettings, Region, ReorderQuestInput, SettingsPatch, UnstickQuestInput,
    UpdateLandmarkPatch, UpdateQuestPatch,
};

pub fn make_id(prefix: &str) -> String {
    let raw = Uuid::new_v4().simple().to_string();
    format!("{}-{}", prefix, &raw[..8])
}

pub struct LocalRealmStore {
    data_dir: PathBuf,
    state: PersistedRealm,
    undo_stack: Vec<(String, PersistedRealm)>,
}

impl LocalRealmStore {
    pub fn new(data_dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&data_dir);
        let state = Self::load_from(&data_dir);
        Self {
            data_dir,
            state,
            undo_stack: Vec::new(),
        }
    }

    fn local_file(&self) -> PathBuf {
        self.data_dir.join("realm-state.json")
    }

    fn meta_file(&self) -> PathBuf {
        self.data_dir.join("map-meta.json")
    }

    fn load_from(data_dir: &PathBuf) -> PersistedRealm {
        let path = data_dir.join("realm-state.json");
        if path.exists() {
            if let Ok(raw) = fs::read_to_string(&path) {
                if let Ok(parsed) = serde_json::from_str::<PersistedRealm>(&raw) {
                    if !parsed.regions.is_empty() {
                        return parsed;
                    }
                }
            }
        }
        let seeded = create_seed_data();
        let _ = fs::create_dir_all(data_dir);
        if let Ok(json) = serde_json::to_string_pretty(&seeded) {
            let _ = fs::write(&path, json);
        }
        seeded
    }

    fn save(&self) {
        let _ = fs::create_dir_all(&self.data_dir);
        if let Ok(json) = serde_json::to_string_pretty(&self.state) {
            let _ = fs::write(self.local_file(), json);
        }
    }

    fn push_undo(&mut self, label: impl Into<String>) {
        self.undo_stack.push((label.into(), self.state.clone()));
        if self.undo_stack.len() > 25 {
            self.undo_stack.remove(0);
        }
    }

    pub fn can_undo(&self) -> (bool, Option<String>) {
        match self.undo_stack.last() {
            Some((label, _)) => (true, Some(label.clone())),
            None => (false, None),
        }
    }

    pub fn undo(&mut self) -> Result<(String, PersistedRealm), String> {
        let (label, snapshot) = self
            .undo_stack
            .pop()
            .ok_or_else(|| "Nothing to undo".to_string())?;
        self.state = snapshot;
        self.save();
        Ok((label, self.state.clone()))
    }

    pub fn get_state(&self) -> PersistedRealm {
        self.state.clone()
    }

    pub fn reset_demo(&mut self) -> PersistedRealm {
        let mode = self.state.settings.mode.clone();
        let onboarding = self.state.settings.onboarding_completed;
        let mut seeded = create_seed_data();
        seeded.settings.mode = mode;
        seeded.settings.onboarding_completed = onboarding;
        self.state = seeded;
        self.save();
        self.state.clone()
    }

    pub fn load_sidecar_meta(&self) -> MapSidecarMeta {
        let path = self.meta_file();
        if path.exists() {
            if let Ok(raw) = fs::read_to_string(&path) {
                if let Ok(parsed) = serde_json::from_str::<MapSidecarMeta>(&raw) {
                    return parsed;
                }
            }
        }
        let meta = MapSidecarMeta {
            traveler_region_id: self.state.traveler_region_id.clone(),
            settings: self.state.settings.clone(),
            chronicle: self.state.chronicle.clone(),
            shutdown_completed_date: self.state.shutdown_completed_date.clone(),
            region_coords: HashMap::new(),
            landmark_layout: HashMap::new(),
        };
        self.save_sidecar_meta(&meta);
        meta
    }

    pub fn save_sidecar_meta(&self, meta: &MapSidecarMeta) {
        let _ = fs::create_dir_all(&self.data_dir);
        if let Ok(json) = serde_json::to_string_pretty(meta) {
            let _ = fs::write(self.meta_file(), json);
        }
    }

    pub fn update_settings(&mut self, patch: SettingsPatch) -> RealmSettings {
        if let Some(v) = patch.mode {
            self.state.settings.mode = v;
        }
        if let Some(v) = patch.map_style {
            self.state.settings.map_style = v;
        }
        if let Some(v) = patch.stale_days {
            self.state.settings.stale_days = v;
        }
        if let Some(v) = patch.fog_days {
            self.state.settings.fog_days = v;
        }
        if let Some(v) = patch.inbox_alert_days {
            self.state.settings.inbox_alert_days = v;
        }
        if let Some(v) = patch.daily_belt_max {
            self.state.settings.daily_belt_max = v;
        }
        if let Some(v) = patch.daily_minutes_budget {
            self.state.settings.daily_minutes_budget = v;
        }
        if let Some(v) = patch.sound_enabled {
            self.state.settings.sound_enabled = v;
        }
        if let Some(v) = patch.use_forecast_tag {
            self.state.settings.use_forecast_tag = v;
        }
        if let Some(v) = patch.auto_detect_omni_focus {
            self.state.settings.auto_detect_omni_focus = v;
        }
        if let Some(v) = patch.onboarding_completed {
            self.state.settings.onboarding_completed = Some(v);
        }
        if let Some(v) = patch.custom_agendas {
            self.state.settings.custom_agendas = Some(v);
        }
        if let Some(v) = patch.folder_mapping {
            self.state.settings.folder_mapping = v;
        }
        self.save();

        let mut meta = self.load_sidecar_meta();
        meta.settings = self.state.settings.clone();
        self.save_sidecar_meta(&meta);
        self.state.settings.clone()
    }

    pub fn move_traveler(&mut self, region_id: &str) {
        self.state.traveler_region_id = region_id.to_string();
        self.save();
        let mut meta = self.load_sidecar_meta();
        meta.traveler_region_id = region_id.to_string();
        self.save_sidecar_meta(&meta);
    }

    pub fn add_chronicle(
        &mut self,
        entry_type: &str,
        title: String,
        region_id: Option<String>,
        region_name: Option<String>,
        landmark_name: Option<String>,
    ) -> ChronicleEntry {
        let full = ChronicleEntry {
            id: make_id("chr"),
            entry_type: entry_type.to_string(),
            title,
            region_id,
            region_name,
            landmark_name,
            timestamp: Utc::now().to_rfc3339(),
        };
        self.state.chronicle.insert(0, full.clone());
        self.state.chronicle.truncate(150);
        self.save();

        let mut meta = self.load_sidecar_meta();
        meta.chronicle.insert(0, full.clone());
        meta.chronicle.truncate(150);
        self.save_sidecar_meta(&meta);
        full
    }

    pub fn capture_inbox(&mut self, title: &str, note: Option<String>) -> Quest {
        let now = Utc::now().to_rfc3339();
        let max_order = self
            .state
            .quests
            .iter()
            .filter(|q| q.landmark_id.is_none() && q.region_id.is_none() && q.status == "active")
            .map(|q| q.order)
            .max()
            .map(|m| m + 1)
            .unwrap_or(0);

        let quest = Quest {
            id: make_id("q"),
            omni_focus_id: None,
            landmark_id: None,
            region_id: None,
            title: title.trim().to_string(),
            note: note.map(|n| n.trim().to_string()).filter(|n| !n.is_empty()),
            status: "active".into(),
            flagged: false,
            waiting: false,
            waiting_for: None,
            waiting_since: None,
            someday: false,
            repeating: None,
            repeat_summary: None,
            due_date: None,
            defer_date: None,
            estimated_minutes: None,
            energy: None,
            tags: Vec::new(),
            order: max_order,
            created_at: now.clone(),
            updated_at: now,
            completed_at: None,
        };
        self.state.quests.push(quest.clone());
        self.save();
        quest
    }

    pub fn add_quest(&mut self, input: AddQuestInput) -> Result<Quest, String> {
        let landmark = if let Some(ref lm_id) = input.landmark_id {
            let found = self
                .state
                .landmarks
                .iter()
                .find(|l| &l.id == lm_id)
                .cloned()
                .ok_or_else(|| "Landmark not found".to_string())?;
            Some(found)
        } else {
            None
        };

        let resolved_region_id = match &landmark {
            Some(lm) => Some(lm.region_id.clone()),
            None => input.region_id.clone(),
        };
        let resolved_lm_id = landmark.as_ref().map(|l| l.id.clone());

        let now = Utc::now().to_rfc3339();
        let next_order = self
            .state
            .quests
            .iter()
            .filter(|q| q.landmark_id == resolved_lm_id && q.region_id == resolved_region_id)
            .map(|q| q.order)
            .max()
            .map(|m| m + 1)
            .unwrap_or(0);

        let waiting = input.waiting.unwrap_or(false);
        let mut tags = input.tags.unwrap_or_default();
        if waiting && !tags.iter().any(|t| t.eq_ignore_ascii_case("waiting")) {
            tags.push("Waiting".into());
        }
        let mut seen = HashSet::new();
        tags.retain(|t| seen.insert(t.clone()));

        let quest = Quest {
            id: make_id("q"),
            omni_focus_id: None,
            landmark_id: resolved_lm_id.clone(),
            region_id: resolved_region_id,
            title: input.title.trim().to_string(),
            note: input
                .note
                .map(|n| n.trim().to_string())
                .filter(|n| !n.is_empty()),
            status: "active".into(),
            flagged: input.flagged.unwrap_or(false),
            waiting,
            waiting_for: input
                .waiting_for
                .map(|w| w.trim().to_string())
                .filter(|w| !w.is_empty()),
            waiting_since: if waiting { Some(now.clone()) } else { None },
            someday: landmark
                .as_ref()
                .map(|l| l.status == "someday")
                .unwrap_or(false),
            repeating: None,
            repeat_summary: None,
            due_date: input.due_date,
            defer_date: None,
            estimated_minutes: input.estimated_minutes,
            energy: input.energy,
            tags,
            order: next_order,
            created_at: now.clone(),
            updated_at: now.clone(),
            completed_at: None,
        };

        self.state.quests.push(quest.clone());
        if let Some(ref lm_id) = resolved_lm_id {
            if let Some(lm) = self.state.landmarks.iter_mut().find(|l| &l.id == lm_id) {
                lm.updated_at = now;
            }
        }
        self.save();
        Ok(quest)
    }

    pub fn complete_quest(
        &mut self,
        quest_id: &str,
        is_quick_strike: bool,
    ) -> Result<(Quest, bool, Option<String>), String> {
        let q_idx = self
            .state
            .quests
            .iter()
            .position(|q| q.id == quest_id)
            .ok_or_else(|| "Quest not found".to_string())?;
        let title = self.state.quests[q_idx].title.clone();
        self.push_undo(format!("Complete \"{}\"", title));

        let now = Utc::now().to_rfc3339();
        let (landmark_id, region_id) = {
            let q = &mut self.state.quests[q_idx];
            q.status = "completed".into();
            q.flagged = false;
            q.completed_at = Some(now.clone());
            q.updated_at = now.clone();
            (q.landmark_id.clone(), q.region_id.clone())
        };

        let mut landmark_name = None;
        let mut landmark_active = false;
        if let Some(ref lm_id) = landmark_id {
            if let Some(lm) = self.state.landmarks.iter_mut().find(|l| &l.id == lm_id) {
                lm.updated_at = now.clone();
                lm.last_flourished_at = Some(now.clone());
                landmark_name = Some(lm.name.clone());
                landmark_active = lm.status == "active";
            }
        }

        let region_name = region_id
            .as_ref()
            .and_then(|rid| self.state.regions.iter().find(|r| &r.id == rid))
            .map(|r| r.name.clone());

        let remaining_active = match &landmark_id {
            Some(lm_id) => self
                .state
                .quests
                .iter()
                .filter(|q| q.landmark_id.as_deref() == Some(lm_id.as_str()) && q.status == "active")
                .count(),
            None => 1,
        };

        self.add_chronicle(
            if is_quick_strike {
                "quick_strike"
            } else {
                "quest_completed"
            },
            title,
            region_id,
            region_name,
            landmark_name,
        );

        let quest = self.state.quests[q_idx].clone();
        self.save();
        Ok((quest, landmark_active && remaining_active == 0, landmark_id))
    }

    pub fn drop_quest(&mut self, quest_id: &str) -> Result<Quest, String> {
        let q_idx = self
            .state
            .quests
            .iter()
            .position(|q| q.id == quest_id)
            .ok_or_else(|| "Quest not found".to_string())?;
        let title = self.state.quests[q_idx].title.clone();
        self.push_undo(format!("Release \"{}\"", title));

        let now = Utc::now().to_rfc3339();
        let (landmark_id, region_id) = {
            let q = &mut self.state.quests[q_idx];
            q.status = "dropped".into();
            q.flagged = false;
            q.updated_at = now.clone();
            (q.landmark_id.clone(), q.region_id.clone())
        };

        let landmark_name = landmark_id.as_ref().and_then(|lm_id| {
            let lm = self.state.landmarks.iter_mut().find(|l| &l.id == lm_id)?;
            lm.updated_at = now.clone();
            Some(lm.name.clone())
        });
        let region_name = region_id
            .as_ref()
            .and_then(|rid| self.state.regions.iter().find(|r| &r.id == rid))
            .map(|r| r.name.clone());

        self.add_chronicle("loop_released", title, region_id, region_name, landmark_name);
        let quest = self.state.quests[q_idx].clone();
        self.save();
        Ok(quest)
    }

    pub fn defer_quest(&mut self, quest_id: &str, defer_until_iso: &str) -> Result<Quest, String> {
        let q_idx = self
            .state
            .quests
            .iter()
            .position(|q| q.id == quest_id)
            .ok_or_else(|| "Quest not found".to_string())?;
        let title = self.state.quests[q_idx].title.clone();
        self.push_undo(format!("Defer \"{}\"", title));

        let now = Utc::now();
        let q = &mut self.state.quests[q_idx];
        q.defer_date = Some(defer_until_iso.to_string());
        q.flagged = false;
        if let Some(ref due) = q.due_date {
            if let Ok(parsed) = DateTime::parse_from_rfc3339(due) {
                if parsed.with_timezone(&Utc) < now {
                    q.due_date = Some(defer_until_iso.to_string());
                }
            }
        }
        q.updated_at = now.to_rfc3339();
        let res = q.clone();
        self.save();
        Ok(res)
    }

    pub fn update_quest(&mut self, quest_id: &str, patch: UpdateQuestPatch) -> Result<Quest, String> {
        let q_idx = self
            .state
            .quests
            .iter()
            .position(|q| q.id == quest_id)
            .ok_or_else(|| "Quest not found".to_string())?;
        let now = Utc::now().to_rfc3339();

        let new_lm_id = patch.landmark_id.clone();
        let new_region_id = patch.region_id.clone();

        {
            let q = &mut self.state.quests[q_idx];
            if let Some(t) = patch.title {
                q.title = t.trim().to_string();
            }
            if let Some(n) = patch.note {
                q.note = if n.is_empty() { None } else { Some(n) };
            }
            if let Some(f) = patch.flagged {
                q.flagged = f;
            }
            if let Some(d) = patch.due_date {
                q.due_date = d;
            }
            if let Some(d) = patch.defer_date {
                q.defer_date = d;
            }
            if let Some(m) = patch.estimated_minutes {
                q.estimated_minutes = m;
            }
            if let Some(e) = patch.energy {
                q.energy = e;
            }
            if let Some(s) = patch.someday {
                q.someday = s;
            }
            if let Some(wf) = patch.waiting_for {
                q.waiting_for = if wf.trim().is_empty() { None } else { Some(wf) };
            }
            if let Some(tags) = patch.tags {
                let mut seen = HashSet::new();
                q.tags = tags.into_iter().filter(|t| seen.insert(t.clone())).collect();
            }
            if let Some(w) = patch.waiting {
                q.waiting = w;
                if w {
                    if q.waiting_since.is_none() {
                        q.waiting_since = Some(now.clone());
                    }
                    if !q.tags.iter().any(|t| t == "Waiting") {
                        q.tags.push("Waiting".into());
                    }
                } else {
                    q.waiting_since = None;
                    q.tags.retain(|t| t != "Waiting");
                }
            }
            q.updated_at = now.clone();
        }

        if let Some(lm_opt) = new_lm_id {
            self.state.quests[q_idx].landmark_id = lm_opt.clone();
            if let Some(ref lm_id) = lm_opt {
                if let Some(lm) = self.state.landmarks.iter_mut().find(|l| &l.id == lm_id) {
                    lm.updated_at = now.clone();
                    let rid = lm.region_id.clone();
                    let is_someday = lm.status == "someday";
                    self.state.quests[q_idx].region_id = Some(rid);
                    self.state.quests[q_idx].someday = is_someday;
                }
            } else if let Some(reg_opt) = new_region_id {
                self.state.quests[q_idx].region_id = reg_opt;
            }
        } else if let Some(reg_opt) = new_region_id {
            self.state.quests[q_idx].region_id = reg_opt;
        }

        let res = self.state.quests[q_idx].clone();
        self.save();
        Ok(res)
    }

    pub fn create_landmark(&mut self, input: CreateLandmarkInput) -> Result<Landmark, String> {
        let region = self
            .state
            .regions
            .iter()
            .find(|r| r.id == input.region_id)
            .cloned()
            .ok_or_else(|| "Region not found".to_string())?;
        let now = Utc::now().to_rfc3339();
        let is_someday = input.status.as_deref() == Some("someday");

        let existing_in_region = self
            .state
            .landmarks
            .iter()
            .filter(|l| l.region_id == region.id && l.status == "active")
            .count();
        let existing_someday = self
            .state
            .landmarks
            .iter()
            .filter(|l| l.status == "someday")
            .count();

        let (x, y) = if is_someday {
            (
                1110.0 + ((existing_someday % 3) as f64) * 85.0,
                665.0 + ((existing_someday / 3) as f64) * 72.0,
            )
        } else {
            let angle = (existing_in_region as f64 * 1.9 + 0.6) % (std::f64::consts::PI * 2.0);
            let radius = 58.0 + ((existing_in_region % 3) as f64) * 28.0;
            (
                (region.cx + angle.cos() * radius).clamp(170.0, 1260.0).round(),
                (region.cy + angle.sin() * (radius * 0.72)).clamp(145.0, 690.0).round(),
            )
        };

        let default_icon = match region.theme.as_str() {
            "hearth" => "cottage",
            "haven" => "gazebo",
            "woods" => "workshop",
            "frontier" => "signpost",
            "keep" => "keep",
            _ => "lighthouse",
        };

        let lm = Landmark {
            id: make_id("lm"),
            omni_focus_id: None,
            region_id: region.id,
            name: input.name.trim().to_string(),
            outcome: input
                .outcome
                .map(|o| o.trim().to_string())
                .filter(|o| !o.is_empty()),
            note: input
                .note
                .map(|n| n.trim().to_string())
                .filter(|n| !n.is_empty()),
            icon: input.icon.unwrap_or_else(|| default_icon.into()),
            kind: input.kind.unwrap_or_else(|| "sequential".into()),
            status: if is_someday { "someday".into() } else { "active".into() },
            x,
            y,
            created_at: now.clone(),
            updated_at: now.clone(),
            last_reviewed_at: Some(now),
            completed_at: None,
            last_flourished_at: None,
        };
        self.state.landmarks.push(lm.clone());
        self.save();
        Ok(lm)
    }

    pub fn update_landmark(
        &mut self,
        landmark_id: &str,
        patch: UpdateLandmarkPatch,
    ) -> Result<Landmark, String> {
        let lm_idx = self
            .state
            .landmarks
            .iter()
            .position(|l| l.id == landmark_id)
            .ok_or_else(|| "Landmark not found".to_string())?;
        let now = Utc::now().to_rfc3339();
        let prev_status = self.state.landmarks[lm_idx].status.clone();

        {
            let lm = &mut self.state.landmarks[lm_idx];
            if let Some(n) = patch.name {
                lm.name = n.trim().to_string();
            }
            if let Some(o) = patch.outcome {
                lm.outcome = if o.trim().is_empty() {
                    None
                } else {
                    Some(o.trim().to_string())
                };
            }
            if let Some(n) = patch.note {
                lm.note = if n.is_empty() { None } else { Some(n) };
            }
            if let Some(i) = patch.icon {
                lm.icon = i;
            }
            if let Some(k) = patch.kind {
                lm.kind = k;
            }
            if let Some(x) = patch.x {
                lm.x = x;
            }
            if let Some(y) = patch.y {
                lm.y = y;
            }
            if let Some(rid) = patch.region_id {
                lm.region_id = rid;
            }
            lm.updated_at = now.clone();
        }

        if let Some(new_status) = patch.status {
            if new_status != prev_status {
                self.state.landmarks[lm_idx].status = new_status.clone();
                if new_status == "completed" {
                    self.state.landmarks[lm_idx].completed_at = Some(now.clone());
                    self.state.landmarks[lm_idx].last_flourished_at = Some(now.clone());
                    let rid = self.state.landmarks[lm_idx].region_id.clone();
                    let name = self.state.landmarks[lm_idx].name.clone();
                    let rname = self
                        .state
                        .regions
                        .iter()
                        .find(|r| r.id == rid)
                        .map(|r| r.name.clone());
                    self.add_chronicle("landmark_completed", name.clone(), Some(rid), rname, Some(name));
                } else if new_status == "someday" {
                    let count = self
                        .state
                        .landmarks
                        .iter()
                        .filter(|l| l.status == "someday")
                        .count()
                        .saturating_sub(1);
                    self.state.landmarks[lm_idx].x = 1110.0 + ((count % 3) as f64) * 85.0;
                    self.state.landmarks[lm_idx].y = 665.0 + ((count / 3) as f64) * 72.0;
                } else if new_status == "active" && prev_status == "someday" {
                    let rid = self.state.landmarks[lm_idx].region_id.clone();
                    let lm_id = self.state.landmarks[lm_idx].id.clone();
                    if let Some(region) = self.state.regions.iter().find(|r| r.id == rid).cloned() {
                        let active_count = self
                            .state
                            .landmarks
                            .iter()
                            .filter(|l| l.region_id == region.id && l.status == "active" && l.id != lm_id)
                            .count();
                        let angle = (active_count as f64 * 1.9 + 0.6) % (std::f64::consts::PI * 2.0);
                        self.state.landmarks[lm_idx].x = (region.cx + angle.cos() * 72.0).round();
                        self.state.landmarks[lm_idx].y = (region.cy + angle.sin() * 52.0).round();
                    }
                    self.state.landmarks[lm_idx].last_reviewed_at = Some(now);
                }
            }
        }

        let res = self.state.landmarks[lm_idx].clone();
        self.save();
        Ok(res)
    }

    pub fn mark_region_reviewed(&mut self, region_id: &str) -> Result<Region, String> {
        let r_idx = self
            .state
            .regions
            .iter()
            .position(|r| r.id == region_id)
            .ok_or_else(|| "Region not found".to_string())?;
        let now = Utc::now().to_rfc3339();
        self.state.regions[r_idx].last_reviewed_at = Some(now.clone());
        for lm in &mut self.state.landmarks {
            if lm.region_id == region_id && lm.status == "active" {
                lm.last_reviewed_at = Some(now.clone());
            }
        }
        let region = self.state.regions[r_idx].clone();
        self.add_chronicle(
            "region_reviewed",
            format!("Walked & cleared mist in {}", region.name),
            Some(region.id.clone()),
            Some(region.name.clone()),
            None,
        );
        self.save();
        Ok(region)
    }

    pub fn rename_region(&mut self, region_id: &str, name: &str) -> Result<Region, String> {
        let region = self
            .state
            .regions
            .iter_mut()
            .find(|r| r.id == region_id)
            .ok_or_else(|| "Region not found".to_string())?;
        region.name = name.trim().to_string();
        let res = region.clone();
        self.save();
        Ok(res)
    }

    pub fn reorder_quest(&mut self, input: ReorderQuestInput) -> Result<Quest, String> {
        let q_idx = self
            .state
            .quests
            .iter()
            .position(|q| q.id == input.quest_id)
            .ok_or_else(|| "Quest not found".to_string())?;
        let title = self.state.quests[q_idx].title.clone();
        self.push_undo(format!("Move \"{}\"", title));

        let now = Utc::now().to_rfc3339();
        let mut resolved_region_id = input.target_region_id.clone();
        if let Some(ref lm_id) = input.target_landmark_id {
            if let Some(lm) = self.state.landmarks.iter_mut().find(|l| &l.id == lm_id) {
                resolved_region_id = Some(lm.region_id.clone());
                self.state.quests[q_idx].someday = lm.status == "someday";
                lm.updated_at = now.clone();
            }
        }

        self.state.quests[q_idx].landmark_id = input.target_landmark_id.clone();
        self.state.quests[q_idx].region_id = resolved_region_id.clone();
        self.state.quests[q_idx].updated_at = now;

        let mut sibling_ids: Vec<(String, i64)> = self
            .state
            .quests
            .iter()
            .filter(|q| {
                q.id != input.quest_id
                    && q.status == "active"
                    && q.landmark_id == input.target_landmark_id
                    && q.region_id == resolved_region_id
            })
            .map(|q| (q.id.clone(), q.order))
            .collect();
        sibling_ids.sort_by_key(|(_, ord)| *ord);

        let mut ordered_ids: Vec<String> = sibling_ids.into_iter().map(|(id, _)| id).collect();
        let clamped = input.target_index.min(ordered_ids.len());
        ordered_ids.insert(clamped, input.quest_id.clone());

        for (idx, id) in ordered_ids.iter().enumerate() {
            if let Some(q) = self.state.quests.iter_mut().find(|q| &q.id == id) {
                q.order = idx as i64;
            }
        }

        let res = self
            .state
            .quests
            .iter()
            .find(|q| q.id == input.quest_id)
            .cloned()
            .unwrap();
        self.save();
        Ok(res)
    }

    pub fn chain_quest_after(
        &mut self,
        quest_id: &str,
        after_quest_id: &str,
    ) -> Result<(String, bool, bool), String> {
        if quest_id == after_quest_id {
            return Err("Cannot chain a task after itself".into());
        }
        let drag_title = self
            .state
            .quests
            .iter()
            .find(|q| q.id == quest_id)
            .map(|q| q.title.clone())
            .ok_or_else(|| "Dragged quest not found".to_string())?;
        let after_q = self
            .state
            .quests
            .iter()
            .find(|q| q.id == after_quest_id)
            .cloned()
            .ok_or_else(|| "Target quest not found".to_string())?;

        self.push_undo(format!("Chain \"{}\" after \"{}\"", drag_title, after_q.title));
        let now = Utc::now().to_rfc3339();

        let (target_lm_id, target_region_id, project_name, created_project, switched_to_sequential) =
            if let Some(lm_id) = after_q.landmark_id.clone() {
                let lm = self
                    .state
                    .landmarks
                    .iter_mut()
                    .find(|l| l.id == lm_id)
                    .ok_or_else(|| "Target project not found".to_string())?;
                let switched = lm.kind != "sequential";
                lm.kind = "sequential".into();
                lm.updated_at = now.clone();
                (
                    lm.id.clone(),
                    lm.region_id.clone(),
                    lm.name.clone(),
                    false,
                    switched,
                )
            } else {
                let rid = after_q
                    .region_id
                    .clone()
                    .or_else(|| self.state.regions.first().map(|r| r.id.clone()))
                    .ok_or_else(|| "No region available for new sequential project".to_string())?;
                let lm = self.create_landmark(CreateLandmarkInput {
                    region_id: rid.clone(),
                    name: after_q.title.clone(),
                    outcome: None,
                    note: None,
                    icon: None,
                    kind: Some("sequential".into()),
                    status: Some("active".into()),
                    source_quest_id: None,
                })?;
                if let Some(aq) = self.state.quests.iter_mut().find(|q| q.id == after_quest_id) {
                    aq.landmark_id = Some(lm.id.clone());
                    aq.region_id = Some(rid.clone());
                    aq.someday = false;
                    aq.order = 0;
                    aq.updated_at = now.clone();
                }
                (lm.id, rid, lm.name, true, false)
            };

        if let Some(dq) = self.state.quests.iter_mut().find(|q| q.id == quest_id) {
            dq.landmark_id = Some(target_lm_id.clone());
            dq.region_id = Some(target_region_id.clone());
            dq.someday = false;
            dq.updated_at = now;
        }

        // Place dragged quest immediately after after_quest_id in the project's active order
        let mut sibling_ids: Vec<(String, i64)> = self
            .state
            .quests
            .iter()
            .filter(|q| {
                q.id != quest_id
                    && q.status == "active"
                    && q.landmark_id.as_deref() == Some(target_lm_id.as_str())
            })
            .map(|q| (q.id.clone(), q.order))
            .collect();
        sibling_ids.sort_by_key(|(_, ord)| *ord);

        let mut ordered: Vec<String> = sibling_ids.into_iter().map(|(id, _)| id).collect();
        let insert_pos = ordered
            .iter()
            .position(|id| id == after_quest_id)
            .map(|p| p + 1)
            .unwrap_or(ordered.len());
        ordered.insert(insert_pos, quest_id.to_string());

        for (idx, id) in ordered.iter().enumerate() {
            if let Some(q) = self.state.quests.iter_mut().find(|q| &q.id == id) {
                q.order = idx as i64;
            }
        }

        self.save();
        Ok((project_name, created_project, switched_to_sequential))
    }

    pub fn unstick_quest(
        &mut self,
        quest_id: &str,
        input: UnstickQuestInput,
    ) -> Result<Option<String>, String> {
        let q_idx = self
            .state
            .quests
            .iter()
            .position(|q| q.id == quest_id)
            .ok_or_else(|| "Quest not found".to_string())?;
        let clean_steps: Vec<String> = input
            .steps
            .into_iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        if clean_steps.is_empty() {
            return Err("At least one step required".into());
        }

        let orig = self.state.quests[q_idx].clone();
        self.push_undo(format!("Unstick \"{}\"", orig.title));
        let now = Utc::now().to_rfc3339();

        let mut target_lm_id = orig.landmark_id.clone();
        let mut target_region_id = orig
            .region_id
            .clone()
            .or_else(|| self.state.regions.first().map(|r| r.id.clone()));

        if target_lm_id.is_none() {
            if let Some(ref rid) = target_region_id {
                let lm = self.create_landmark(CreateLandmarkInput {
                    region_id: rid.clone(),
                    name: input
                        .new_project_name
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| orig.title.clone()),
                    outcome: Some(
                        input
                            .outcome
                            .filter(|s| !s.trim().is_empty())
                            .unwrap_or_else(|| format!("{} — finished cleanly", orig.title)),
                    ),
                    note: None,
                    icon: None,
                    kind: Some("sequential".into()),
                    status: Some("active".into()),
                    source_quest_id: None,
                })?;
                target_lm_id = Some(lm.id);
            }
        }

        let base_order = orig.order;
        if let Some(q) = self.state.quests.iter_mut().find(|q| q.id == quest_id) {
            q.status = "dropped".into();
            q.flagged = false;
            q.updated_at = now.clone();
        }

        if let Some(ref lm_id) = target_lm_id {
            if let Some(lm) = self.state.landmarks.iter_mut().find(|l| &l.id == lm_id) {
                lm.kind = "sequential".into();
                lm.updated_at = now.clone();
                target_region_id = Some(lm.region_id.clone());
            }
            for q in &mut self.state.quests {
                if q.landmark_id.as_deref() == Some(lm_id.as_str())
                    && q.status == "active"
                    && q.order > base_order
                {
                    q.order += clean_steps.len() as i64;
                }
            }
        }

        for (idx, step_title) in clean_steps.into_iter().enumerate() {
            let micro = Quest {
                id: make_id("q"),
                omni_focus_id: None,
                landmark_id: target_lm_id.clone(),
                region_id: target_region_id.clone(),
                title: step_title,
                note: None,
                status: "active".into(),
                flagged: idx == 0 && orig.flagged,
                waiting: false,
                waiting_for: None,
                waiting_since: None,
                someday: false,
                repeating: None,
                repeat_summary: None,
                due_date: None,
                defer_date: None,
                estimated_minutes: Some(if idx == 0 { 5 } else { 15 }),
                energy: Some(if idx == 0 { "low".into() } else { "medium".into() }),
                tags: if idx == 0 {
                    vec!["Quick Win".into(), "Low Energy".into()]
                } else {
                    vec![]
                },
                order: base_order + idx as i64,
                created_at: now.clone(),
                updated_at: now.clone(),
                completed_at: None,
            };
            self.state.quests.push(micro);
        }

        self.save();
        Ok(target_lm_id)
    }

    pub fn add_region(
        &mut self,
        name: &str,
        requested_slot_id: Option<String>,
    ) -> Result<Region, String> {
        let placeholder_defs = [
            ("slot-1", 248.0, 178.0, "#0d9488", "#0f766e"),
            ("slot-2", 548.0, 422.0, "#d97706", "#b45309"),
            ("slot-3", 1020.0, 405.0, "#db2777", "#be185d"),
            ("slot-4", 888.0, 682.0, "#0284c7", "#0369a1"),
            ("slot-5", 295.0, 384.0, "#65a30d", "#4d7c0f"),
        ];

        let used: HashSet<String> = self
            .state
            .regions
            .iter()
            .filter_map(|r| r.slot_id.clone())
            .collect();

        let chosen = requested_slot_id
            .as_deref()
            .filter(|s| !used.contains(*s))
            .and_then(|s| placeholder_defs.iter().find(|d| d.0 == s))
            .or_else(|| placeholder_defs.iter().find(|d| !used.contains(d.0)))
            .ok_or_else(|| {
                "All 5 extra map placeholders are currently in use. Remove or rename one to add another."
                    .to_string()
            })?;

        self.push_undo(format!("Add region \"{}\"", name.trim()));
        let region = Region {
            id: make_id("reg"),
            name: name.trim().to_string(),
            omni_focus_id: None,
            theme: "custom".into(),
            slot_id: Some(chosen.0.into()),
            cx: chosen.1,
            cy: chosen.2,
            tint: chosen.3.into(),
            accent: chosen.4.into(),
            order: self.state.regions.len(),
            last_reviewed_at: Some(Utc::now().to_rfc3339()),
        };
        self.state.regions.push(region.clone());
        self.save();
        Ok(region)
    }

    pub fn record_daily_shutdown(&mut self, win_note: &str, today_date_str: &str) {
        let clean = if win_note.trim().is_empty() {
            "Day closed peacefully — all loose loops tucked away.".to_string()
        } else {
            win_note.trim().to_string()
        };
        self.state.shutdown_completed_date = Some(today_date_str.to_string());
        self.add_chronicle("daily_shutdown", clean, None, None, None);
        let mut meta = self.load_sidecar_meta();
        meta.shutdown_completed_date = Some(today_date_str.to_string());
        self.save_sidecar_meta(&meta);
        self.save();
    }

    pub fn reopen_day(&mut self) {
        self.state.shutdown_completed_date = None;
        let mut meta = self.load_sidecar_meta();
        meta.shutdown_completed_date = None;
        self.save_sidecar_meta(&meta);
        self.save();
    }

    pub fn delete_region(&mut self, region_id: &str) -> Result<(), String> {
        let region = self
            .state
            .regions
            .iter()
            .find(|r| r.id == region_id)
            .cloned()
            .ok_or_else(|| "Region not found".to_string())?;
        if region.theme != "custom" {
            return Err("Core regions can be renamed, not deleted.".into());
        }
        self.push_undo(format!("Remove region \"{}\"", region.name));

        let lm_ids: HashSet<String> = self
            .state
            .landmarks
            .iter()
            .filter(|l| l.region_id == region_id)
            .map(|l| l.id.clone())
            .collect();

        for q in &mut self.state.quests {
            if q.region_id.as_deref() == Some(region_id)
                || q.landmark_id
                    .as_ref()
                    .map(|id| lm_ids.contains(id))
                    .unwrap_or(false)
            {
                q.region_id = None;
                q.landmark_id = None;
            }
        }
        self.state.landmarks.retain(|l| l.region_id != region_id);
        self.state.regions.retain(|r| r.id != region_id);
        if self.state.traveler_region_id == region_id {
            self.state.traveler_region_id = self
                .state
                .regions
                .first()
                .map(|r| r.id.clone())
                .unwrap_or_default();
        }
        self.save();
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_store() -> LocalRealmStore {
        let dir = std::env::temp_dir().join(format!("lra-test-{}", Uuid::new_v4()));
        LocalRealmStore::new(dir)
    }

    #[test]
    fn seeds_generic_realms_and_supports_undo() {
        let mut store = temp_store();
        let initial = store.get_state();
        assert_eq!(initial.regions.len(), 5);
        assert_eq!(initial.regions[0].name, "Home");

        let captured = store.capture_inbox("Test loop", None);
        let (_, _, _) = store.complete_quest(&captured.id, false).unwrap();
        assert!(store.can_undo().0);
        let (label, restored) = store.undo().unwrap();
        assert!(label.contains("Test loop"));
        assert_eq!(
            restored
                .quests
                .iter()
                .find(|q| q.id == captured.id)
                .unwrap()
                .status,
            "active"
        );
    }

    #[test]
    fn unstick_splits_task_into_sequential_micro_steps() {
        let mut store = temp_store();
        let q = store.capture_inbox("Big scary task", None);
        let lm_id = store
            .unstick_quest(
                &q.id,
                UnstickQuestInput {
                    steps: vec!["Step 1".into(), "Step 2".into(), "Step 3".into()],
                    new_project_name: Some("Small Steps".into()),
                    outcome: Some("Done cleanly".into()),
                },
            )
            .unwrap();
        assert!(lm_id.is_some());
        let state = store.get_state();
        assert_eq!(
            state.quests.iter().filter(|x| x.landmark_id == lm_id && x.status == "active").count(),
            3
        );
    }

    #[test]
    fn add_and_delete_custom_region_preserves_tasks() {
        let mut store = temp_store();
        let reg = store.add_region("Health", None).unwrap();
        assert_eq!(reg.theme, "custom");
        let q = store
            .add_quest(AddQuestInput {
                landmark_id: None,
                region_id: Some(reg.id.clone()),
                title: "Book checkup".into(),
                note: None,
                flagged: None,
                waiting: None,
                waiting_for: None,
                due_date: None,
                estimated_minutes: Some(5),
                energy: Some("low".into()),
                tags: None,
            })
            .unwrap();
        store.delete_region(&reg.id).unwrap();
        let state = store.get_state();
        let moved = state.quests.iter().find(|x| x.id == q.id).unwrap();
        assert!(moved.region_id.is_none());
    }

    #[test]
    fn chain_quest_after_promotes_single_actions_to_sequential_project() {
        let mut store = temp_store();
        let a = store
            .add_quest(AddQuestInput {
                landmark_id: None,
                region_id: Some("reg-home".into()),
                title: "Step A".into(),
                note: None,
                flagged: None,
                waiting: None,
                waiting_for: None,
                due_date: None,
                estimated_minutes: None,
                energy: None,
                tags: None,
            })
            .unwrap();
        let b = store
            .add_quest(AddQuestInput {
                landmark_id: None,
                region_id: Some("reg-home".into()),
                title: "Step B".into(),
                note: None,
                flagged: None,
                waiting: None,
                waiting_for: None,
                due_date: None,
                estimated_minutes: None,
                energy: None,
                tags: None,
            })
            .unwrap();

        let (proj_name, created, switched) = store.chain_quest_after(&b.id, &a.id).unwrap();
        assert_eq!(proj_name, "Step A");
        assert!(created);
        assert!(!switched);

        let state = store.get_state();
        let a_after = state.quests.iter().find(|q| q.id == a.id).unwrap();
        let b_after = state.quests.iter().find(|q| q.id == b.id).unwrap();
        assert!(a_after.landmark_id.is_some());
        assert_eq!(a_after.landmark_id, b_after.landmark_id);
        assert_eq!(a_after.order, 0);
        assert_eq!(b_after.order, 1);
        let lm = state
            .landmarks
            .iter()
            .find(|l| Some(&l.id) == a_after.landmark_id.as_ref())
            .unwrap();
        assert_eq!(lm.kind, "sequential");
    }
}
