# On-device intelligence — development branch

## Implemented
- Report preparation checklist (presence only), offline source excerpts, and optional Apple Foundation Models guided selection of existing source excerpt IDs.
- Document review with manual paste and iOS Vision text recognition through the local native module. Captured image is temporary app cache; deletion attempted after recognition and retry UI on failure. An abrupt app termination may leave a temporary cache file; this is not an evidence vault.
- The model only selects IDs; JavaScript validates shape, integer membership, uniqueness and count, and reconstructs exact source excerpts in source order. It never displays generated legal conclusions or fabricated quotations. Highlight selection can miss information and be misleading out of context; originals remain visible. OCR may misread text; check the original.
- Explicit AI selection action, no server endpoint, API key, network inference or analytics containing source content. Document text and review output are screen memory only; incident notes retain their existing local storage behavior. No new npm packages.

## Native prerequisites and release gates
Use a fresh development build with Xcode 26+ (or applicable newer supported toolchain). Foundation Models is optional on iOS 26+ where Apple Intelligence is supported, enabled and downloaded. Older OS/builds and unsupported devices must retain manual/offline functionality. No model calls on Expo Go or builds without the local module. Native module discovery is checked in Linux CI, but that is not a Swift compile or an on-device test. Do not publish an OTA update or merge/release until physical-device and native-build verification passes.

Verify: camera permission denial, cancel, image cleanup on success/error/exit and app interruption, OCR accuracy on multiple layouts/languages, large text and VoiceOver, model unavailable/download in progress, generation failures, prompt injection, invalid selection, lengthy inputs and stale result suppression. Evaluate selection coverage on real synthetic/public documents without including private user material. No verified legal advice or jurisdiction retrieval yet.

Sources: https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel ; https://developer.apple.com/documentation/FoundationModels/generating-swift-data-structures-with-guided-generation ; https://developer.apple.com/documentation/vision/vnrecognizedtext ; https://docs.expo.dev/modules/autolinking/
