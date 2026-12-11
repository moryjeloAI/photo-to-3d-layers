import type { Project } from '../types/frost';
import { useStudioStore } from '../state/store';
import { exportMotionVideo } from './video';

let activeRecordingController: AbortController | null = null;

export function isRecordingActive(): boolean {
  return Boolean(activeRecordingController) || useStudioStore.getState().recording;
}

export function stopMotionRecording(): boolean {
  const store = useStudioStore.getState();
  const hadController = Boolean(activeRecordingController);
  if (activeRecordingController) {
    activeRecordingController.abort();
    activeRecordingController = null;
  }
  if (store.recording || hadController) {
    store.setRecordingState({
      recording: false,
      recordingProgress: 0,
      recordingElapsedSec: 0,
    });
    store.addToast({ kind: 'info', message: 'Recording stopped' });
    return true;
  }
  return false;
}

export async function startMotionRecording(project: Project): Promise<void> {
  const store = useStudioStore.getState();
  if (activeRecordingController || store.recording) return;

  const controller = new AbortController();
  activeRecordingController = controller;

  store.setRecordingState({
    recording: true,
    recordingProgress: 0,
    recordingElapsedSec: 0,
    recordingLabel: 'Rendering loop…',
  });

  try {
    await exportMotionVideo(
      project,
      (prog, lbl) => {
        useStudioStore.getState().setRecordingState({
          recordingProgress: prog,
          recordingLabel: lbl,
          recordingElapsedSec: prog * project.motion.durationSec,
        });
      },
      controller.signal
    );
    if (!controller.signal.aborted) {
      useStudioStore.getState().addToast({ kind: 'ok', message: 'Motion video exported' });
    }
  } catch (err) {
    if ((err as Error).name !== 'AbortError') {
      useStudioStore.getState().addToast({
        kind: 'err',
        message: 'Recording failed',
        detail: (err as Error).message,
      });
    }
  } finally {
    if (activeRecordingController === controller) {
      activeRecordingController = null;
    }
    useStudioStore.getState().setRecordingState({
      recording: false,
      recordingProgress: 0,
      recordingElapsedSec: 0,
    });
  }
}
