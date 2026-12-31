import {reactive} from 'vue'
import {makeTrialClock} from './trial.js'

// Session only. Saving a review still requires explicit confirmation.
export const {trialClock,startTrial,pauseTrial,finishTrial}=makeTrialClock(reactive({}))
