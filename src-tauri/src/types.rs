use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Region {
    pub id: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub omni_focus_id: Option<String>,
    pub theme: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub slot_id: Option<String>,
    pub cx: f64,
    pub cy: f64,
    pub tint: String,
    pub accent: String,
    pub order: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_reviewed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Landmark {
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub omni_focus_id: Option<String>,
    pub region_id: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub outcome: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    pub icon: String,
    pub kind: String,
    pub status: String,
    pub x: f64,
    pub y: f64,
    pub created_at: String,
    pub updated_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_reviewed_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub completed_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_flourished_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Quest {
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub omni_focus_id: Option<String>,
    pub landmark_id: Option<String>,
    pub region_id: Option<String>,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    pub status: String,
    pub flagged: bool,
    pub waiting: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub waiting_for: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub waiting_since: Option<String>,
    pub someday: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repeating: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repeat_summary: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub due_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub defer_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub estimated_minutes: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub energy: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    pub order: i64,
    pub created_at: String,
    pub updated_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub completed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChronicleEntry {
    pub id: String,
    #[serde(rename = "type")]
    pub entry_type: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub region_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub region_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub landmark_name: Option<String>,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RealmSettings {
    #[serde(default = "default_mode")]
    pub mode: String,
    #[serde(default = "default_map_style")]
    pub map_style: String,
    #[serde(default = "default_stale_days")]
    pub stale_days: i64,
    #[serde(default = "default_fog_days")]
    pub fog_days: i64,
    #[serde(default = "default_inbox_alert_days")]
    pub inbox_alert_days: i64,
    #[serde(default = "default_belt_max")]
    pub daily_belt_max: i64,
    #[serde(default = "default_minutes_budget")]
    pub daily_minutes_budget: i64,
    #[serde(default)]
    pub sound_enabled: bool,
    #[serde(default = "default_true")]
    pub use_forecast_tag: bool,
    #[serde(default = "default_true")]
    pub auto_detect_omni_focus: bool,
    #[serde(default)]
    pub onboarding_completed: Option<bool>,
    #[serde(default)]
    pub custom_agendas: Option<Vec<String>>,
    #[serde(default)]
    pub folder_mapping: HashMap<String, String>,
}

fn default_mode() -> String {
    "local".into()
}
fn default_map_style() -> String {
    "illustrated".into()
}
fn default_stale_days() -> i64 {
    7
}
fn default_fog_days() -> i64 {
    7
}
fn default_inbox_alert_days() -> i64 {
    2
}
fn default_belt_max() -> i64 {
    5
}
fn default_minutes_budget() -> i64 {
    180
}
fn default_true() -> bool {
    true
}

impl Default for RealmSettings {
    fn default() -> Self {
        Self {
            mode: default_mode(),
            map_style: default_map_style(),
            stale_days: default_stale_days(),
            fog_days: default_fog_days(),
            inbox_alert_days: default_inbox_alert_days(),
            daily_belt_max: default_belt_max(),
            daily_minutes_budget: default_minutes_budget(),
            sound_enabled: false,
            use_forecast_tag: true,
            auto_detect_omni_focus: true,
            onboarding_completed: Some(false),
            custom_agendas: Some(vec![
                "Agenda: Manager".to_string(),
                "Agenda: Partner".to_string(),
            ]),
            folder_mapping: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub mode: Option<String>,
    pub map_style: Option<String>,
    pub stale_days: Option<i64>,
    pub fog_days: Option<i64>,
    pub inbox_alert_days: Option<i64>,
    pub daily_belt_max: Option<i64>,
    pub daily_minutes_budget: Option<i64>,
    pub sound_enabled: Option<bool>,
    pub use_forecast_tag: Option<bool>,
    pub auto_detect_omni_focus: Option<bool>,
    pub onboarding_completed: Option<bool>,
    pub custom_agendas: Option<Vec<String>>,
    pub folder_mapping: Option<HashMap<String, String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OmniFocusStatus {
    pub installed: bool,
    pub running: bool,
    pub pro_available: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub app_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    pub mode: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_synced_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub available_folders: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RealmState {
    pub regions: Vec<Region>,
    pub landmarks: Vec<Landmark>,
    pub quests: Vec<Quest>,
    pub chronicle: Vec<ChronicleEntry>,
    pub traveler_region_id: String,
    pub settings: RealmSettings,
    pub omni_focus: OmniFocusStatus,
    pub can_undo: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_undo_label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shutdown_completed_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedRealm {
    pub regions: Vec<Region>,
    pub landmarks: Vec<Landmark>,
    pub quests: Vec<Quest>,
    pub chronicle: Vec<ChronicleEntry>,
    pub traveler_region_id: String,
    #[serde(default)]
    pub settings: RealmSettings,
    #[serde(default)]
    pub shutdown_completed_date: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegionCoordMeta {
    pub cx: Option<f64>,
    pub cy: Option<f64>,
    pub tint: Option<String>,
    pub accent: Option<String>,
    pub theme: Option<String>,
    pub slot_id: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LandmarkLayoutMeta {
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub icon: Option<String>,
    pub outcome: Option<String>,
    pub last_flourished_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapSidecarMeta {
    pub traveler_region_id: String,
    #[serde(default)]
    pub settings: RealmSettings,
    #[serde(default)]
    pub chronicle: Vec<ChronicleEntry>,
    #[serde(default)]
    pub shutdown_completed_date: Option<String>,
    #[serde(default)]
    pub region_coords: HashMap<String, RegionCoordMeta>,
    #[serde(default)]
    pub landmark_layout: HashMap<String, LandmarkLayoutMeta>,
}

/* ============================================================
   COMMAND INPUT / OUTPUT DTOs
   ============================================================ */

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddQuestInput {
    pub landmark_id: Option<String>,
    pub region_id: Option<String>,
    pub title: String,
    pub note: Option<String>,
    pub flagged: Option<bool>,
    pub waiting: Option<bool>,
    pub waiting_for: Option<String>,
    pub due_date: Option<String>,
    pub estimated_minutes: Option<i64>,
    pub energy: Option<String>,
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, Deserialize, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CompleteQuestMeta {
    pub is_quick_strike: Option<bool>,
    pub title: Option<String>,
    pub region_id: Option<String>,
    pub region_name: Option<String>,
    pub landmark_id: Option<String>,
    pub landmark_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompleteQuestResponse {
    pub state: RealmState,
    pub landmark_now_empty: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub landmark_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DropQuestMeta {
    pub title: Option<String>,
    pub region_id: Option<String>,
    pub region_name: Option<String>,
    pub landmark_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateQuestPatch {
    pub title: Option<String>,
    pub note: Option<String>,
    pub flagged: Option<bool>,
    pub waiting: Option<bool>,
    pub waiting_for: Option<String>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub due_date: Option<Option<String>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub defer_date: Option<Option<String>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub estimated_minutes: Option<Option<i64>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub energy: Option<Option<String>>,
    pub tags: Option<Vec<String>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub landmark_id: Option<Option<String>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub region_id: Option<Option<String>>,
    pub someday: Option<bool>,
}

fn deserialize_double_option<'de, T, D>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    Deserialize::deserialize(deserializer).map(Some)
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReorderQuestInput {
    pub quest_id: String,
    pub target_region_id: Option<String>,
    pub target_landmark_id: Option<String>,
    pub target_index: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChainQuestResponse {
    pub state: RealmState,
    pub project_name: String,
    pub created_project: bool,
    pub switched_to_sequential: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnstickQuestInput {
    pub steps: Vec<String>,
    pub new_project_name: Option<String>,
    pub outcome: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateLandmarkInput {
    pub region_id: String,
    pub name: String,
    pub outcome: Option<String>,
    pub note: Option<String>,
    pub icon: Option<String>,
    pub kind: Option<String>,
    pub status: Option<String>,
    pub source_quest_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateLandmarkPatch {
    pub name: Option<String>,
    pub outcome: Option<String>,
    pub note: Option<String>,
    pub icon: Option<String>,
    pub kind: Option<String>,
    pub status: Option<String>,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub region_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InitializeOmniFocusResult {
    pub created_folders: Vec<String>,
    pub created_tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InitializeOmniFocusResponse {
    pub result: InitializeOmniFocusResult,
    pub state: RealmState,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UndoResponse {
    pub undone_label: String,
    pub state: RealmState,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddRegionResponse {
    pub created: Region,
    pub state: RealmState,
}
