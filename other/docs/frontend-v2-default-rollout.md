# V2 portal rollout

V2 is the portal interface at all normal screen URLs. The earlier shell, version switches and separate preview screen tree have been removed. Bookmarks to the former preview routes redirect to the corresponding main routes with their query string and fragment. The main routes still apply their screen permissions.

The V2 shell owns navigation, display preferences, saved views and Investigation shortcuts. The existing screen modules continue to own data, trading rules and workflows. Orders opens with its production filter panel.

Build and deploy the frontend image using the [OpenShift handoff](OPENSHIFT_SPLIT_UAT.md). The frontend runtime file supplies the API base URL and request timeout. Old frontend version keys have no effect.

Previous preview acceptance results are recorded in [Phase 1](frontend-v2-phase1-validation.md) and [Phase 2](frontend-v2-phase2-validation.md).
