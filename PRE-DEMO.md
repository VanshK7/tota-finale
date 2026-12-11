# Before anything goes on stage

Checked by hand, in this order, on the production domain. Each line takes seconds;
together they are the difference between a demo and an apology.

1. **The domain points at the right deployment.** The production alias
   `tota-finale.vercel.app` must resolve to a deployment of the **tota-finale**
   project, not the sibling `repo` project. The `repo` project has no environment
   configured, so it serves a build that cannot answer a single turn.
   `curl -s https://tota-finale.vercel.app/api/health` must return `200` with
   `{"ok":true, ...}`. If it says *"The demo is not configured yet"*, the alias is
   on the wrong deployment: fix the alias before anything else.

2. **The domain answers a real page.** `curl -s -o /dev/null -w '%{http_code}'
   https://tota-finale.vercel.app` returns `200`.

3. **Silence and room tone produce no turn.** With the microphone open, a quiet
   room must not call the backend at all, and the screen must say
   "मैं सुन नहीं पाई। फिर से बोलिए, आराम से।"

4. **One real sentence is heard and answered**, with `listen`, `listen2`, `chat`
   and `tts` in the network log.

5. **The Therapist view shows Practice recordings with its toggle off**, and no
   list until the toggle is turned on.

6. **The freeze.** After Saturday night, no alias changes unless something is
   broken. A fix on Sunday goes onto the deployment that is already live, not
   through a new alias move.
