use chrono::Utc;
use std::sync::Mutex;
use tauri::State;

use crate::omnifocus::OmniFocusBridge;
use crate::store::LocalRealmStore;
use crate::types::{
    AddQuestInput, AddRegionResponse, ChainQuestResponse, CompleteQuestMeta, CompleteQuestResponse,
    CreateLandmarkInput, DropQuestMeta, InitializeOmniFocusResponse, InitializeOmniFocusResult,
    LandmarkLayoutMeta, OmniFocusStatus, RealmState, RegionCoordMeta, ReorderQuestInput,
    SettingsPatch, UndoResponse, UnstickQuestInput, UpdateLandmarkPatch, UpdateQuestPatch,
};

pub struct AppState {
    pub store: Mutex<LocalRealmStore>,
    pub bridge: OmniFocusBridge,
}

impl AppState {
    fn is_live_omnifocus(&self) -> bool {
        self.store.lock().unwrap().get_state().settings.mode == "omnifocus"
    }

    async fn build_realm_state(
        &self,
        allow_cached_ms: Option<u64>,
        force_status: bool,
    ) -> RealmState {
        let (local, can_undo, last_undo_label) = {
            let s = self.store.lock().unwrap();
            let (cu, lul) = s.can_undo();
            (s.get_state(), cu, lul)
        };
        let mode = local.settings.mode.clone();
        let of_status = self.bridge.get_status(&mode, force_status).await;

        if mode == "omnifocus"
            && of_status.installed
            && of_status.running
            && of_status.pro_available
        {
            match self.bridge.fetch_raw_realm(allow_cached_ms).await {
                Ok(raw) => {
                    let meta = self.store.lock().unwrap().load_sidecar_meta();
                    let (regions, landmarks, quests) = self.bridge.map_raw_to_realm(&raw, &meta);
                    let traveler_valid = regions.iter().any(|r| r.id == meta.traveler_region_id);
                    let traveler_region_id = if traveler_valid {
                        meta.traveler_region_id
                    } else {
                        regions.first().map(|r| r.id.clone()).unwrap_or_default()
                    };
                    let mut live_status = of_status;
                    live_status.mode = "omnifocus".into();
                    live_status.last_synced_at = Some(Utc::now().to_rfc3339());
                    return RealmState {
                        regions,
                        landmarks,
                        quests,
                        chronicle: meta.chronicle,
                        traveler_region_id,
                        settings: meta.settings,
                        omni_focus: live_status,
                        can_undo: false,
                        last_undo_label: None,
                        shutdown_completed_date: meta.shutdown_completed_date,
                    };
                }
                Err(err) => {
                    let mut err_status = of_status;
                    err_status.mode = "local".into();
                    err_status.error = Some(err);
                    return RealmState {
                        regions: local.regions,
                        landmarks: local.landmarks,
                        quests: local.quests,
                        chronicle: local.chronicle,
                        traveler_region_id: local.traveler_region_id,
                        settings: local.settings,
                        omni_focus: err_status,
                        can_undo,
                        last_undo_label,
                        shutdown_completed_date: local.shutdown_completed_date,
                    };
                }
            }
        }

        RealmState {
            regions: local.regions,
            landmarks: local.landmarks,
            quests: local.quests,
            chronicle: local.chronicle,
            traveler_region_id: local.traveler_region_id,
            settings: local.settings,
            omni_focus: of_status,
            can_undo,
            last_undo_label,
            shutdown_completed_date: local.shutdown_completed_date,
        }
    }
}

#[tauri::command]
pub async fn get_state(
    state: State<'_, AppState>,
    force: Option<bool>,
) -> Result<RealmState, String> {
    Ok(state.build_realm_state(None, force.unwrap_or(false)).await)
}

#[tauri::command]
pub async fn get_omnifocus_status(state: State<'_, AppState>) -> Result<OmniFocusStatus, String> {
    let mode = state.store.lock().unwrap().get_state().settings.mode;
    Ok(state.bridge.get_status(&mode, true).await)
}

#[tauri::command]
pub async fn initialize_omnifocus(
    state: State<'_, AppState>,
) -> Result<InitializeOmniFocusResponse, String> {
    let region_names: Vec<String> = state
        .store
        .lock()
        .unwrap()
        .get_state()
        .regions
        .into_iter()
        .map(|r| r.name)
        .collect();
    let (created_folders, created_tags) = state.bridge.initialize_realm(region_names).await?;
    state.store.lock().unwrap().update_settings(SettingsPatch {
        mode: Some("omnifocus".into()),
        map_style: None,
        stale_days: None,
        fog_days: None,
        inbox_alert_days: None,
        daily_belt_max: None,
        daily_minutes_budget: None,
        sound_enabled: None,
        use_forecast_tag: None,
        auto_detect_omni_focus: None,
        onboarding_completed: None,
        custom_agendas: None,
        folder_mapping: None,
    });
    let next_state = state.build_realm_state(None, true).await;
    Ok(InitializeOmniFocusResponse {
        result: InitializeOmniFocusResult {
            created_folders,
            created_tags,
        },
        state: next_state,
    })
}

#[tauri::command]
pub async fn update_settings(
    state: State<'_, AppState>,
    patch: SettingsPatch,
) -> Result<RealmState, String> {
    state.store.lock().unwrap().update_settings(patch);
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn reset_demo(state: State<'_, AppState>) -> Result<RealmState, String> {
    state.store.lock().unwrap().reset_demo();
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn undo(state: State<'_, AppState>) -> Result<UndoResponse, String> {
    if state.is_live_omnifocus() {
        return Err("Use Cmd+Z inside OmniFocus to undo live sync changes".into());
    }
    let (undone_label, _) = state.store.lock().unwrap().undo()?;
    let next_state = state.build_realm_state(None, false).await;
    Ok(UndoResponse {
        undone_label,
        state: next_state,
    })
}

#[tauri::command]
pub async fn complete_shutdown(
    state: State<'_, AppState>,
    win_note: Option<String>,
    date_str: Option<String>,
) -> Result<RealmState, String> {
    let today = date_str
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| Utc::now().format("%Y-%m-%d").to_string());
    state
        .store
        .lock()
        .unwrap()
        .record_daily_shutdown(win_note.as_deref().unwrap_or(""), &today);
    Ok(state.build_realm_state(Some(30_000), false).await)
}

#[tauri::command]
pub async fn reopen_day(state: State<'_, AppState>) -> Result<RealmState, String> {
    state.store.lock().unwrap().reopen_day();
    Ok(state.build_realm_state(Some(30_000), false).await)
}

#[tauri::command]
pub async fn reorder_quest(
    state: State<'_, AppState>,
    input: ReorderQuestInput,
) -> Result<RealmState, String> {
    if state.is_live_omnifocus() {
        state.bridge.reorder_task(input).await?;
    } else {
        state.store.lock().unwrap().reorder_quest(input)?;
    }
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn chain_quest_after(
    state: State<'_, AppState>,
    quest_id: String,
    after_quest_id: String,
) -> Result<ChainQuestResponse, String> {
    let (project_name, created_project, switched_to_sequential) = if state.is_live_omnifocus() {
        state
            .bridge
            .chain_task_after(&quest_id, &after_quest_id)
            .await?
    } else {
        state
            .store
            .lock()
            .unwrap()
            .chain_quest_after(&quest_id, &after_quest_id)?
    };
    let next_state = state.build_realm_state(None, false).await;
    Ok(ChainQuestResponse {
        state: next_state,
        project_name,
        created_project,
        switched_to_sequential,
    })
}

#[tauri::command]
pub async fn unstick_quest(
    state: State<'_, AppState>,
    quest_id: String,
    input: UnstickQuestInput,
) -> Result<RealmState, String> {
    if state.is_live_omnifocus() {
        let outcome = input.outcome.clone();
        let landmark_id = state.bridge.unstick_task(&quest_id, input).await?;
        if let (Some(lm_id), Some(out)) = (landmark_id, outcome) {
            if !out.trim().is_empty() {
                let s = state.store.lock().unwrap();
                let mut meta = s.load_sidecar_meta();
                let entry = meta
                    .landmark_layout
                    .entry(lm_id)
                    .or_insert_with(LandmarkLayoutMeta::default);
                entry.outcome = Some(out.trim().to_string());
                s.save_sidecar_meta(&meta);
            }
        }
    } else {
        state.store.lock().unwrap().unstick_quest(&quest_id, input)?;
    }
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn move_traveler(
    state: State<'_, AppState>,
    region_id: String,
) -> Result<RealmState, String> {
    state.store.lock().unwrap().move_traveler(&region_id);
    Ok(state.build_realm_state(Some(30_000), false).await)
}

#[tauri::command]
pub async fn capture_inbox(
    state: State<'_, AppState>,
    title: String,
    note: Option<String>,
) -> Result<RealmState, String> {
    if title.trim().is_empty() {
        return Err("title required".into());
    }
    if state.is_live_omnifocus() {
        state.bridge.capture_inbox(title.trim(), note, None).await?;
    } else {
        state.store.lock().unwrap().capture_inbox(&title, note);
    }
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn add_quest(
    state: State<'_, AppState>,
    input: AddQuestInput,
) -> Result<RealmState, String> {
    if input.title.trim().is_empty() {
        return Err("title required".into());
    }
    if state.is_live_omnifocus() {
        if input.landmark_id.is_some() {
            state.bridge.add_task_to_project(input).await?;
        } else if input.region_id.is_some() {
            state.bridge.add_single_action_to_folder(input).await?;
        } else {
            let title = input.title.trim().to_string();
            let note = input.note.clone();
            state.bridge.capture_inbox(&title, note, Some(input)).await?;
        }
    } else {
        state.store.lock().unwrap().add_quest(input)?;
    }
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn complete_quest(
    state: State<'_, AppState>,
    quest_id: String,
    meta: Option<CompleteQuestMeta>,
) -> Result<CompleteQuestResponse, String> {
    let m = meta.unwrap_or_default();
    let is_quick = m.is_quick_strike.unwrap_or(false);
    let mut landmark_now_empty = false;
    let mut landmark_id = m.landmark_id.clone();

    if state.is_live_omnifocus() {
        state.bridge.complete_task(&quest_id).await?;
        let mut s = state.store.lock().unwrap();
        if let Some(ref lm_id) = landmark_id {
            let mut sidecar = s.load_sidecar_meta();
            let entry = sidecar
                .landmark_layout
                .entry(lm_id.clone())
                .or_insert_with(LandmarkLayoutMeta::default);
            entry.last_flourished_at = Some(Utc::now().to_rfc3339());
            s.save_sidecar_meta(&sidecar);
        }
        s.add_chronicle(
            if is_quick { "quick_strike" } else { "quest_completed" },
            m.title.unwrap_or_else(|| "Completed quest".into()),
            m.region_id,
            m.region_name,
            m.landmark_name,
        );
    } else {
        let (_, empty, lm_id) = state
            .store
            .lock()
            .unwrap()
            .complete_quest(&quest_id, is_quick)?;
        landmark_now_empty = empty;
        landmark_id = lm_id;
    }

    let next_state = state.build_realm_state(None, false).await;
    if state.is_live_omnifocus() {
        if let Some(ref lm_id) = landmark_id {
            let lm_active = next_state
                .landmarks
                .iter()
                .any(|l| &l.id == lm_id && l.status == "active");
            let remaining = next_state
                .quests
                .iter()
                .filter(|q| q.landmark_id.as_deref() == Some(lm_id.as_str()) && q.status == "active")
                .count();
            landmark_now_empty = lm_active && remaining == 0;
        }
    }

    Ok(CompleteQuestResponse {
        state: next_state,
        landmark_now_empty,
        landmark_id,
    })
}

#[tauri::command]
pub async fn drop_quest(
    state: State<'_, AppState>,
    quest_id: String,
    meta: Option<DropQuestMeta>,
) -> Result<RealmState, String> {
    let m = meta.unwrap_or_default();
    if state.is_live_omnifocus() {
        state.bridge.drop_task(&quest_id).await?;
        state.store.lock().unwrap().add_chronicle(
            "loop_released",
            m.title.unwrap_or_else(|| "Released loop".into()),
            m.region_id,
            m.region_name,
            m.landmark_name,
        );
    } else {
        state.store.lock().unwrap().drop_quest(&quest_id)?;
    }
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn defer_quest(
    state: State<'_, AppState>,
    quest_id: String,
    defer_date: String,
) -> Result<RealmState, String> {
    if state.is_live_omnifocus() {
        state.bridge.defer_task(&quest_id, &defer_date).await?;
    } else {
        state
            .store
            .lock()
            .unwrap()
            .defer_quest(&quest_id, &defer_date)?;
    }
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn update_quest(
    state: State<'_, AppState>,
    quest_id: String,
    patch: UpdateQuestPatch,
) -> Result<RealmState, String> {
    if state.is_live_omnifocus() {
        state.bridge.update_task(&quest_id, patch).await?;
    } else {
        state.store.lock().unwrap().update_quest(&quest_id, patch)?;
    }
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn create_landmark(
    state: State<'_, AppState>,
    input: CreateLandmarkInput,
) -> Result<RealmState, String> {
    if input.name.trim().is_empty() {
        return Err("name required".into());
    }
    if state.is_live_omnifocus() {
        let proj_id = state.bridge.create_project(&input).await?;
        let mut s = state.store.lock().unwrap();
        if input.source_quest_id.is_some() {
            s.add_chronicle(
                "loop_released",
                format!("Parked to Someday: {}", input.name.trim()),
                Some(input.region_id.clone()),
                None,
                None,
            );
        }
        if input.outcome.as_deref().map(|o| !o.trim().is_empty()).unwrap_or(false)
            || input.icon.is_some()
        {
            let mut sidecar = s.load_sidecar_meta();
            let entry = sidecar
                .landmark_layout
                .entry(proj_id)
                .or_insert_with(LandmarkLayoutMeta::default);
            if let Some(ref o) = input.outcome {
                if !o.trim().is_empty() {
                    entry.outcome = Some(o.trim().to_string());
                }
            }
            if let Some(ref icon) = input.icon {
                entry.icon = Some(icon.clone());
            }
            s.save_sidecar_meta(&sidecar);
        }
    } else {
        let src_id = input.source_quest_id.clone();
        let mut s = state.store.lock().unwrap();
        s.create_landmark(input)?;
        if let Some(qid) = src_id {
            let _ = s.drop_quest(&qid);
        }
    }
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn update_landmark(
    state: State<'_, AppState>,
    landmark_id: String,
    patch: UpdateLandmarkPatch,
) -> Result<RealmState, String> {
    if state.is_live_omnifocus() {
        if patch.status.is_some()
            || patch.name.is_some()
            || patch.note.is_some()
            || patch.kind.is_some()
        {
            state.bridge.update_project(&landmark_id, &patch).await?;
        }
        let mut s = state.store.lock().unwrap();
        if patch.status.as_deref() == Some("completed") {
            s.add_chronicle(
                "landmark_completed",
                patch.name.clone().unwrap_or_else(|| "Completed project".into()),
                patch.region_id.clone(),
                None,
                None,
            );
        }
        if patch.x.is_some()
            || patch.y.is_some()
            || patch.icon.is_some()
            || patch.outcome.is_some()
        {
            let mut sidecar = s.load_sidecar_meta();
            let entry = sidecar
                .landmark_layout
                .entry(landmark_id)
                .or_insert_with(LandmarkLayoutMeta::default);
            if let Some(x) = patch.x {
                entry.x = Some(x);
            }
            if let Some(y) = patch.y {
                entry.y = Some(y);
            }
            if let Some(icon) = patch.icon {
                entry.icon = Some(icon);
            }
            if let Some(out) = patch.outcome {
                entry.outcome = if out.trim().is_empty() {
                    None
                } else {
                    Some(out.trim().to_string())
                };
            }
            s.save_sidecar_meta(&sidecar);
        }
    } else {
        state
            .store
            .lock()
            .unwrap()
            .update_landmark(&landmark_id, patch)?;
    }
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn mark_region_reviewed(
    state: State<'_, AppState>,
    region_id: String,
    name: Option<String>,
) -> Result<RealmState, String> {
    if state.is_live_omnifocus() {
        state.bridge.mark_folder_reviewed(&region_id).await?;
        let rname = name.clone().unwrap_or_else(|| "region".into());
        state.store.lock().unwrap().add_chronicle(
            "region_reviewed",
            format!("Walked & cleared mist in {}", rname),
            Some(region_id),
            name,
            None,
        );
    } else {
        state.store.lock().unwrap().mark_region_reviewed(&region_id)?;
    }
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn rename_region(
    state: State<'_, AppState>,
    region_id: String,
    name: String,
) -> Result<RealmState, String> {
    if name.trim().is_empty() {
        return Err("name required".into());
    }
    if state.is_live_omnifocus() {
        state.bridge.rename_folder(&region_id, &name).await?;
    } else {
        state
            .store
            .lock()
            .unwrap()
            .rename_region(&region_id, &name)?;
    }
    Ok(state.build_realm_state(None, false).await)
}

#[tauri::command]
pub async fn add_region(
    state: State<'_, AppState>,
    name: String,
    slot_id: Option<String>,
) -> Result<AddRegionResponse, String> {
    if name.trim().is_empty() {
        return Err("name required".into());
    }
    if state.is_live_omnifocus() {
        let folder_id = state.bridge.create_folder(name.trim()).await?;
        if let Some(sid) = slot_id {
            let s = state.store.lock().unwrap();
            let mut sidecar = s.load_sidecar_meta();
            let entry = sidecar
                .region_coords
                .entry(folder_id.clone())
                .or_insert_with(RegionCoordMeta::default);
            entry.slot_id = Some(sid);
            s.save_sidecar_meta(&sidecar);
        }
        let next_state = state.build_realm_state(None, false).await;
        let created = next_state
            .regions
            .iter()
            .find(|r| r.id == folder_id)
            .or_else(|| {
                next_state
                    .regions
                    .iter()
                    .find(|r| r.name.eq_ignore_ascii_case(name.trim()))
            })
            .or_else(|| next_state.regions.last())
            .cloned()
            .ok_or_else(|| "Created region not found".to_string())?;
        Ok(AddRegionResponse {
            created,
            state: next_state,
        })
    } else {
        let created = state.store.lock().unwrap().add_region(&name, slot_id)?;
        let next_state = state.build_realm_state(None, false).await;
        Ok(AddRegionResponse {
            created,
            state: next_state,
        })
    }
}

#[tauri::command]
pub async fn delete_region(
    state: State<'_, AppState>,
    region_id: String,
) -> Result<RealmState, String> {
    if state.is_live_omnifocus() {
        state.bridge.hide_folder(&region_id).await?;
        let s = state.store.lock().unwrap();
        let mut sidecar = s.load_sidecar_meta();
        if sidecar.region_coords.remove(&region_id).is_some() {
            s.save_sidecar_meta(&sidecar);
        }
    } else {
        state.store.lock().unwrap().delete_region(&region_id)?;
    }
    Ok(state.build_realm_state(None, false).await)
}
