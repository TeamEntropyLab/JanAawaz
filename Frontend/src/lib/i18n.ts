import type { Lang } from "./types";

export const en = {
  "brand.tagline": "Citizen voices, heard.",

  "common.loading": "Loading…",
  "common.retry": "Try again",
  "common.cancel": "Cancel",
  "common.back": "Back",
  "common.continue": "Continue",
  "common.copy": "Copy",
  "common.copied": "Copied",
  "common.close": "Close",
  "common.menu": "Menu",
  "common.optional": "Optional",
  "common.error": "Something went wrong. Try again.",
  "common.networkError": "We could not reach the service. Check your connection and try again.",
  "common.backendUnavailable": "The complaint service is not available right now. Try again later.",
  "common.footer": "JanAawaz helps you prepare and track a complaint. Submitting a complaint does not guarantee a resolution.",

  /* Auth */
  "auth.asideHeading": "Your complaint, prepared for action.",
  "auth.asideText":
    "Speak in Nepali or English. JanAawaz turns your voice into a clear complaint record and helps you track it.",
  "auth.statsTitle": "Complaints in JanAawaz",
  "auth.statsUpdated": "Updated {time}",
  "auth.statsNote":
    "These figures show complaint records available through JanAawaz. They do not cover all government activity.",
  "auth.statsUnavailable": "Public complaint figures are not available right now.",
  "auth.statDone": "Completed",
  "auth.statDelayed": "Delayed",
  "auth.statUnaddressed": "Unaddressed",
  "auth.welcome": "Report a public issue in your area.",
  "auth.welcomeLead": "Enter your mobile number to start. We will send you a 6-digit code.",
  "auth.phoneLabel": "Mobile number",
  "auth.phonePlaceholder": "98XXXXXXXX",
  "auth.phoneHint": "Enter a 10-digit Nepali mobile number. We use it only to confirm your reports.",
  "auth.sendOtp": "Send code",
  "auth.sending": "Sending code…",
  "auth.or": "or",
  "auth.trackLinkTitle": "Track an existing complaint",
  "auth.trackLinkSub": "Use your Research ID to see the latest status.",
  "auth.privacy": "We do not ask for documents or passwords. The code confirms your phone number only.",
  "auth.help": "Need help? Ask your ward office for help with a complaint.",
  "auth.phoneRequired": "Enter your mobile number.",
  "auth.phoneInvalid": "Enter a valid 10-digit Nepali mobile number.",
  "auth.otpTitle": "Enter the 6-digit code",
  "auth.otpLead": "We sent a code to this number:",
  "auth.cipherLabel": "Sending code to",
  "auth.changeNumber": "Change number",
  "auth.otpLabel": "6-digit verification code",
  "auth.verify": "Verify and continue",
  "auth.verifying": "Verifying…",
  "auth.resend": "Resend code",
  "auth.resending": "Sending a new code…",
  "auth.resendIn": "Resend code in {s}s",
  "auth.resent": "A new code was sent.",
  "auth.otpInvalid": "Enter all 6 digits.",
  "auth.otpWrong": "That code is not correct. Check the code and try again.",
  "auth.otpExpired": "This code has expired. Request a new code.",
  "auth.verifyFailed": "We could not verify the code. Try again.",
  "auth.verified": "Number verified",
  "auth.verifiedText": "Opening your dashboard…",

  /* Navigation */
  "nav.home": "Home",
  "nav.report": "Report an issue",
  "nav.reports": "My reports",
  "nav.track": "Track a complaint",
  "nav.account": "Account",
  "nav.signOut": "Sign out",
  "nav.signedInWith": "Signed in with",
  "nav.menuLabel": "Open navigation menu",
  "nav.closeMenu": "Close navigation menu",
  "nav.primary": "Main navigation",

  /* Dashboard */
  "dash.title": "Report a problem in your area.",
  "dash.lead":
    "Speak your complaint in Nepali or English. JanAawaz prepares it for follow-up and gives you a Research ID to track it.",
  "dash.reportCta": "Report an issue",
  "dash.trackCta": "Track a complaint",
  "dash.progressTitle": "Complaint progress",
  "dash.totalRecords": "complaint records",
  "dash.chartAria":
    "Complaint progress chart: {total} total. {done} completed, {delayed} delayed, {unaddressed} unaddressed.",
  "dash.chartUnavailableTitle": "Progress figures are unavailable",
  "dash.chartUnavailableText":
    "We could not load public complaint figures right now. Your reports are not affected.",
  "dash.chartEmptyTitle": "No complaint records yet",
  "dash.chartEmptyText": "Figures will appear here after the service receives its first reports.",
  "dash.lastUpdated": "Last updated {time}",
  "dash.chartNote":
    "These figures show complaint records available through JanAawaz. They do not cover all government activity.",
  "dash.recentTitle": "Your recent reports",
  "dash.viewAll": "View all",
  "dash.noReportsTitle": "You have not reported an issue yet",
  "dash.noReportsText": "When you submit a complaint, it will appear here with its status.",
  "dash.reportsUnavailableTitle": "We could not load your reports",
  "dash.reportsUnavailableText": "Check your connection and try again.",
  "dash.loadingReports": "Loading your reports…",
  "dash.viewDetails": "View details",

  /* My reports */
  "reports.title": "My reports",
  "reports.lead": "All complaints submitted from this phone number.",

  /* Statuses */
  "status.submitted": "Submitted",
  "status.pending_processing": "Processing pending",
  "status.under_review": "Under review",
  "status.merged": "Merged",
  "status.in_progress": "In progress",
  "status.resolved": "Resolved",
  "status.rejected": "Rejected",

  /* Track */
  "track.title": "Track a complaint",
  "track.lead": "Enter the Research ID you received when you submitted your complaint.",
  "track.idLabel": "Research ID",
  "track.idPlaceholder": "Enter your unique Research ID",
  "track.idHint":
    "Your Research ID starts with JA- and is not case-sensitive. Example: JA-7K3P9Q.",
  "track.idPrefix": "JA-",
  "track.button": "Track complaint",
  "track.tracking": "Checking status…",
  "track.idRequired": "Enter your Research ID.",
  "track.idInvalid": "Enter a valid Research ID, such as JA-7K3P9Q.",
  "track.notFound": "No complaint found with this Research ID. Check the ID and try again.",
  "track.error": "We could not reach the complaint service. Check your connection and try again.",
  "track.resultTitle": "Complaint status",
  "track.submittedOn": "Submitted",
  "track.status": "Current status",
  "track.location": "Location",
  "track.lastUpdated": "Last updated",
  "track.description": "Summary",
  "track.history": "Progress history",
  "track.noHistory": "No progress updates yet.",
  "track.backHome": "Back to JanAawaz",
  "track.trackAnother": "Track another complaint",
  "track.privacyNote":
    "Public tracking does not show phone numbers, names, audio or transcripts.",
  "track.keepNote": "Keep your Research ID safe. You need it to track this complaint.",
  "track.continueNote": "Continue to sign in and submit your own complaint.",

  /* Report wizard */
  "report.title": "Report an issue",
  "report.step.describe": "Describe",
  "report.step.location": "Location",
  "report.step.photos": "Photos",
  "report.step.review": "Review",
  "report.step.done": "Done",
  "report.stepProgress": "Step {current} of {total}: {label}",
  "report.describeTitle": "Speak your complaint",
  "report.describeLead":
    "Speak naturally in Nepali or mixed Nepali-English. Tell us what is wrong and where it is.",
  "report.mic": "Speak your complaint",
  "report.micRequesting": "Waiting for microphone permission…",
  "report.micRecording": "Recording",
  "report.micSpeakNow": "Speak now…",
  "report.micHint":
    "Your browser will ask for microphone permission. Audio is used only to prepare your complaint.",
  "report.micPermission":
    "Microphone permission is needed to record. Allow it in your browser, or type your complaint instead.",
  "report.micUnsupported": "This browser cannot record audio. Type your complaint instead.",
  "report.micDenied":
    "Microphone access is blocked. Allow it in your browser settings, or type your complaint instead.",
  "report.typeInstead": "Type instead",
  "report.finish": "Finish speaking",
  "report.cancelRec": "Cancel",
  "report.processing": "Preparing your transcript…",
  "report.processingHint": "This can take a few moments. Keep this page open.",
  "report.transcribeFailedTitle": "Transcription is pending",
  "report.transcribeFailedText":
    "The transcription service is not available right now. Your complaint can still be submitted, and processing will finish later.",
  "report.continueWithText": "Continue and type the complaint",
  "report.retryTranscribe": "Try transcription again",
  "report.typeTitle": "Type your complaint",
  "report.typeLead": "Write the issue in Nepali or English. Keep the place and the problem clear.",
  "report.transcriptLabel": "Complaint transcript",
  "report.transcriptHint":
    "You can edit this text. The original recording transcript is kept with your report.",
  "report.transcriptPlaceholder":
    "Example: There is a large pothole near the bus stop in Ward 10 that fills with water when it rains.",
  "report.retake": "Record again",
  "report.continue": "Continue to location",
  "report.transcriptRequired": "Write or record your complaint before continuing.",
  "report.originalNote": "Transcript ready. You can edit it before continuing.",
  "report.noAudioNote": "No recording was saved. The typed complaint will be submitted.",
  "report.locationTitle": "Where is the issue?",
  "report.locationLead":
    "Use your current location, or tap the map to place a pin. You can also enter the address.",
  "report.searchPlaceholder": "Search a place or landmark",
  "report.searchBtn": "Search",
  "report.searchNoResults": "No places found. Move the pin or enter the address manually.",
  "report.searchError": "Place search is not available right now. Tap the map or enter the address.",
  "report.useMyLocation": "Use my location",
  "report.locating": "Finding your location…",
  "report.geoError": "We could not get your location. Tap the map instead.",
  "report.mapUnavailable":
    "The map is not configured. Enter the location details below.",
  "report.mapLoading": "Loading map…",
  "report.mapHint": "Tap the map to place or move the pin. Only places in Nepal can be chosen.",
  "report.outsideNepal": "That point is outside Nepal. Choose a place inside Nepal.",
  "report.addressLabel": "Address or landmark",
  "report.addressRequired": "Enter the address or landmark.",
  "report.addressPlaceholder": "Near the bus stop, Ward 10",
  "report.municipalityLabel": "Municipality or rural municipality",
  "report.municipalityPlaceholder": "Choose a municipality",
  "report.wardLabel": "Ward",
  "report.wardPlaceholder": "Choose a ward",
  "report.selectPlaceholder": "Select…",
  "report.manualNote":
    "If you cannot use the map, enter the address, municipality and ward yourself.",
  "report.pinSet": "Pin placed",
  "report.pinNotSet": "No pin placed",
  "report.locationRequired": "Place a pin on the map before continuing.",
  "report.municipalityRequired": "Choose a municipality.",
  "report.wardRequired": "Choose a ward.",
  "report.locationUnavailable":
    "Municipality and ward lists could not be loaded. Type them manually.",
  "report.continueReview": "Continue to review",
  "report.reviewTitle": "Review your complaint",
  "report.reviewLead":
    "Check the details before you send them. You can edit the transcript or change the location.",
  "report.reviewTranscriptLabel": "What you reported",
  "report.reviewLocationLabel": "Location",
  "report.reviewStatusLabel": "Processing",
  "report.reviewStatusPending": "Transcription pending",
  "report.reviewStatusReady": "Transcript ready",
  "report.editTranscript": "Edit transcript",
  "report.editLocation": "Change location",
  "report.submit": "Submit complaint",
  "report.submitting": "Submitting…",
  "report.submitErrorTitle": "Your complaint was not sent",
  "report.submitErrorText":
    "We could not reach the complaint service. Check your connection and try again. Your details are kept on this page.",
  "report.duplicateTitle": "Possible similar reports",
  "report.duplicateLead":
    "The service found complaints that may be about the same issue. Check them before you submit.",
  "report.duplicateLoading": "Checking for similar reports…",
  "report.duplicateReason": "Similar wording and a nearby location",
  "report.duplicateSame": "This is the same issue",
  "report.duplicateDifferent": "This is a different issue",
  "report.duplicateChosenSame": "Marked as the same issue",
  "report.duplicateChosenDifferent": "Marked as a different issue",
  "report.undo": "Undo",
  "report.duplicateNote":
    "Your report is never merged automatically. A ward officer reviews similar reports first.",
  "report.duplicateCheckFailed":
    "We could not check for similar reports right now. You can still submit.",
  "report.sameIssueNote":
    "Your answer is shared with the officer who reviews this report. Your report is not merged automatically and keeps its own Research ID.",
  "report.processingPendingNote":
    "Transcription is still pending. Your report will be saved now and processed when the service is available.",
  "report.unsavedNote": "Your details stay on this page until the complaint is sent.",
  "report.photosTitle": "Add photos (optional)",
  "report.photosLead": "Photos are optional. Add up to 3 clear images of the issue.",
  "report.photoTake": "Take or choose photos",
  "report.photoTakeCamera": "Take photo",
  "report.photoChooseGallery": "Choose from gallery",
  "report.photoCameraTitle": "Take a complaint photo",
  "report.photoCameraPermission": "Camera access was not allowed. Allow camera permission in your browser and try again.",
  "report.photoCameraSecure": "Camera access needs a secure HTTPS page or localhost.",
  "report.photoLimit": "Maximum 3 photos. JPEG, PNG and WebP are supported.",
  "report.photoPreviewAlt": "Preview of the complaint photo",
  "report.photoUploading": "Uploading",
  "report.photoUploadError": "The photo could not be uploaded. You can retry.",
  "report.photoRemove": "Remove",
  "report.reviewPhotosLabel": "Photos",
  "report.editPhotos": "Edit photos",
  "report.noPhotosAdded": "No photos added.",
  "report.photoCount": "{count} photo(s)",
  "report.photoUnavailable": "Photo unavailable",
  "report.photoClose": "Close photo",
  "report.photoPrev": "Previous photo",
  "report.photoNext": "Next photo",
  "report.photoEnlarge": "Enlarge photo",

  /* Success */
  "success.title": "Complaint received",
  "success.lead": "Keep your Research ID safe. Use it to track this complaint.",
  "success.refLabel": "Research ID",
  "success.copyId": "Copy Research ID",
  "success.copiedId": "Copied",
  "success.submittedLabel": "Submitted",
  "success.statusLabel": "Initial status",
  "success.locationLabel": "Location",
  "success.processingNote":
    "Your complaint is received. Transcription is still pending and will finish when the service is available.",
  "success.viewReport": "View complaint",
  "success.backDashboard": "Back to dashboard",
  "success.trackNow": "Track this complaint",
} as const;

export type TranslationKey = keyof typeof en;

const ne: Record<TranslationKey, string> = {
  "brand.tagline": "नागरिकको आवाज, सरकारको ध्यान।",

  "common.loading": "लोड हुँदै…",
  "common.retry": "फेरि प्रयास गर्नुहोस्",
  "common.cancel": "रद्द गर्नुहोस्",
  "common.back": "पछाडि",
  "common.continue": "अगाडि बढ्नुहोस्",
  "common.copy": "कपी गर्नुहोस्",
  "common.copied": "कपी भयो",
  "common.close": "बन्द गर्नुहोस्",
  "common.menu": "मेनु",
  "common.optional": "वैकल्पिक",
  "common.error": "केही गडबड भयो। फेरि प्रयास गर्नुहोस्।",
  "common.networkError": "सेवासम्म पुग्न सकिएन। इन्टरनेट जाँचेर फेरि प्रयास गर्नुहोस्।",
  "common.backendUnavailable": "उजुरी सेवा अहिले उपलब्ध छैन। पछि फेरि प्रयास गर्नुहोस्।",
  "common.footer":
    "जनआवाजले उजुरी तयार पार्न र ट्र्याक गर्न मद्दत गर्छ। उजुरी पेश गर्दैमा समाधान हुने ग्यारेन्टी हुँदैन।",

  "auth.asideHeading": "तपाईंको उजुरी, कार्यका लागि तयार।",
  "auth.asideText":
    "नेपाली वा अङ्ग्रेजीमा बोल्नुहोस्। जनआवाजले तपाईंको आवाजलाई स्पष्ट उजुरीमा बदल्छ र ट्र्याक गर्न मद्दत गर्छ।",
  "auth.statsTitle": "जनआवाजमा रहेका उजुरी",
  "auth.statsUpdated": "अन्तिम अपडेट: {time}",
  "auth.statsNote":
    "यी संख्या जनआवाजमा उपलब्ध उजुरी अभिलेख हुन्। यसले सरकारका सबै काम समेट्दैन।",
  "auth.statsUnavailable": "सार्वजनिक उजुरी संख्या अहिले उपलब्ध छैन।",
  "auth.statDone": "सम्पन्न",
  "auth.statDelayed": "ढिलाइ",
  "auth.statUnaddressed": "सम्बोधन नभएका",
  "auth.welcome": "आफ्नो क्षेत्रको समस्या रिपोर्ट गर्नुहोस्।",
  "auth.welcomeLead": "सुरु गर्न मोबाइल नम्बर हाल्नुहोस्। हामी ६ अङ्कको कोड पठाउनेछौं।",
  "auth.phoneLabel": "मोबाइल नम्बर",
  "auth.phonePlaceholder": "98XXXXXXXX",
  "auth.phoneHint": "१० अङ्कको नेपाली मोबाइल नम्बर हाल्नुहोस्। यो तपाईंको उजुरी पुष्टि गर्न मात्र प्रयोग हुन्छ।",
  "auth.sendOtp": "कोड पठाउनुहोस्",
  "auth.sending": "कोड पठाइँदै…",
  "auth.or": "वा",
  "auth.trackLinkTitle": "पहिले पठाइएको उजुरी हेर्नुहोस्",
  "auth.trackLinkSub": "आफ्नो रिसर्च आईडी हालेर पछिल्लो अवस्था हेर्नुहोस्।",
  "auth.privacy": "हामी कागजात वा पासवर्ड माग्दैनौं। कोडले तपाईंको फोन नम्बर मात्र पुष्टि गर्छ।",
  "auth.help": "सहयोग चाहियो? उजुरीका लागि आफ्नो वडा कार्यालयमा सोध्नुहोस्।",
  "auth.phoneRequired": "मोबाइल नम्बर हाल्नुहोस्।",
  "auth.phoneInvalid": "१० अङ्कको मान्य नेपाली मोबाइल नम्बर हाल्नुहोस्।",
  "auth.otpTitle": "६ अङ्कको कोड हाल्नुहोस्",
  "auth.otpLead": "हामीले यो नम्बरमा कोड पठाएका छौं:",
  "auth.cipherLabel": "कोड पठाइएको नम्बर",
  "auth.changeNumber": "नम्बर बदल्नुहोस्",
  "auth.otpLabel": "६ अङ्कको पुष्टि कोड",
  "auth.verify": "पुष्टि गरी अगाडि बढ्नुहोस्",
  "auth.verifying": "पुष्टि हुँदै…",
  "auth.resend": "कोड पुनः पठाउनुहोस्",
  "auth.resending": "नयाँ कोड पठाइँदै…",
  "auth.resendIn": "{s} सेकेन्डमा पुनः पठाउन मिल्नेछ",
  "auth.resent": "नयाँ कोड पठाइयो।",
  "auth.otpInvalid": "६ वटै अङ्क हाल्नुहोस्।",
  "auth.otpWrong": "कोड सही छैन। कोड जाँचेर फेरि प्रयास गर्नुहोस्।",
  "auth.otpExpired": "यो कोडको समय सकियो। नयाँ कोड माग्नुहोस्।",
  "auth.verifyFailed": "कोड पुष्टि हुन सकेन। फेरि प्रयास गर्नुहोस्।",
  "auth.verified": "नम्बर पुष्टि भयो",
  "auth.verifiedText": "ड्यासबोर्ड खुल्दैछ…",

  "nav.home": "गृहपृष्ठ",
  "nav.report": "उजुरी दिनुहोस्",
  "nav.reports": "मेरा उजुरी",
  "nav.track": "उजुरी ट्र्याक",
  "nav.account": "खाता",
  "nav.signOut": "लगआउट",
  "nav.signedInWith": "यो नम्बरले साइन इन:",
  "nav.menuLabel": "नेभिगेसन मेनु खोल्नुहोस्",
  "nav.closeMenu": "नेभिगेसन मेनु बन्द गर्नुहोस्",
  "nav.primary": "मुख्य नेभिगेसन",

  "dash.title": "आफ्नो क्षेत्रको समस्या रिपोर्ट गर्नुहोस्।",
  "dash.lead":
    "नेपाली वा अङ्ग्रेजीमा उजुरी बोल्नुहोस्। जनआवाजले यसलाई कारबाहीका लागि तयार पार्छ र ट्र्याक गर्न रिसर्च आईडी दिन्छ।",
  "dash.reportCta": "उजुरी दिनुहोस्",
  "dash.trackCta": "उजुरी ट्र्याक गर्नुहोस्",
  "dash.progressTitle": "उजुरीको प्रगति",
  "dash.totalRecords": "उजुरी अभिलेख",
  "dash.chartAria":
    "उजुरी प्रगति चार्ट: कुल {total}। {done} सम्पन्न, {delayed} ढिलाइ, {unaddressed} सम्बोधन नभएका।",
  "dash.chartUnavailableTitle": "प्रगति विवरण उपलब्ध छैन",
  "dash.chartUnavailableText":
    "सार्वजनिक उजुरी संख्या अहिले लोड हुन सकेन। तपाईंका उजुरीमा यसको असर पर्दैन।",
  "dash.chartEmptyTitle": "अहिलेसम्म उजुरी अभिलेख छैन",
  "dash.chartEmptyText": "पहिलो उजुरी प्राप्त भएपछि संख्या यहाँ देखिनेछ।",
  "dash.lastUpdated": "अन्तिम अपडेट {time}",
  "dash.chartNote":
    "यी संख्या जनआवाजमा उपलब्ध उजुरी अभिलेख हुन्। यसले सरकारका सबै काम समेट्दैन।",
  "dash.recentTitle": "तपाईंका हालका उजुरी",
  "dash.viewAll": "सबै हेर्नुहोस्",
  "dash.noReportsTitle": "तपाईंले अहिलेसम्म उजुरी दिनुभएको छैन",
  "dash.noReportsText": "उजुरी पेश गरेपछि त्यो यहाँ अवस्थासहित देखिनेछ।",
  "dash.reportsUnavailableTitle": "तपाईंका उजुरी लोड हुन सकेनन्",
  "dash.reportsUnavailableText": "इन्टरनेट जाँचेर फेरि प्रयास गर्नुहोस्।",
  "dash.loadingReports": "उजुरी लोड हुँदै…",
  "dash.viewDetails": "विवरण हेर्नुहोस्",

  "reports.title": "मेरा उजुरी",
  "reports.lead": "यो फोन नम्बरबाट पेश गरिएका सबै उजुरी।",

  "status.submitted": "पेश गरिएको",
  "status.pending_processing": "प्रशोधन बाँकी",
  "status.under_review": "समीक्षामा",
  "status.merged": "गाभिएको",
  "status.in_progress": "कार्यान्वयनमा",
  "status.resolved": "समाधान भएको",
  "status.rejected": "अस्वीकृत",

  "track.title": "उजुरी ट्र्याक गर्नुहोस्",
  "track.lead": "उजुरी पेश गर्दा पाएको रिसर्च आईडी हाल्नुहोस्।",
  "track.idLabel": "रिसर्च आईडी",
  "track.idPlaceholder": "आफ्नो रिसर्च आईडी हाल्नुहोस्",
  "track.idHint":
    "रिसर्च आईडी JA- बाट सुरु हुन्छ। ठूला वा साना अक्षरले फरक पर्दैन। उदाहरण: JA-7K3P9Q",
  "track.idPrefix": "JA-",
  "track.button": "उजुरी हेर्नुहोस्",
  "track.tracking": "अवस्था जाँचिँदै…",
  "track.idRequired": "रिसर्च आईडी हाल्नुहोस्।",
  "track.idInvalid": "मान्य रिसर्च आईडी हाल्नुहोस्, जस्तै JA-7K3P9Q।",
  "track.notFound": "यो रिसर्च आईडीको उजुरी भेटिएन। आईडी जाँचेर फेरि प्रयास गर्नुहोस्।",
  "track.error": "उजुरी सेवासम्म पुग्न सकिएन। इन्टरनेट जाँचेर फेरि प्रयास गर्नुहोस्।",
  "track.resultTitle": "उजुरीको अवस्था",
  "track.submittedOn": "पेश गरिएको",
  "track.status": "हालको अवस्था",
  "track.location": "स्थान",
  "track.lastUpdated": "अन्तिम अपडेट",
  "track.description": "सारांश",
  "track.history": "प्रगति विवरण",
  "track.noHistory": "अहिलेसम्म प्रगति विवरण छैन।",
  "track.backHome": "जनआवाजको मुख्य पृष्ठमा फर्कनुहोस्",
  "track.trackAnother": "अर्को उजुरी हेर्नुहोस्",
  "track.privacyNote": "सार्वजनिक ट्र्याकिङमा फोन नम्बर, नाम, अडियो वा ट्रान्सक्रिप्ट देखाइँदैन।",
  "track.keepNote": "आफ्नो रिसर्च आईडी सुरक्षित राख्नुहोस्। यो उजुरी ट्र्याक गर्न आवश्यक हुन्छ।",
  "track.continueNote": "आफ्नै उजुरी दिन साइन इन गरी अगाडि बढ्नुहोस्।",

  "report.title": "उजुरी दिनुहोस्",
  "report.step.describe": "वर्णन",
  "report.step.location": "स्थान",
  "report.step.photos": "फोटो",
  "report.step.review": "समीक्षा",
  "report.step.done": "सम्पन्न",
  "report.stepProgress": "चरण {current} / {total}: {label}",
  "report.describeTitle": "आफ्नो उजुरी बोल्नुहोस्",
  "report.describeLead":
    "नेपाली वा नेपाली-अङ्ग्रेजी मिश्रित भाषामा सहजै बोल्नुहोस्। समस्या के छ र कहाँ छ, बताउनुहोस्।",
  "report.mic": "आफ्नो उजुरी बोल्नुहोस्",
  "report.micRequesting": "माइक्रोफोन अनुमतिको प्रतीक्षा…",
  "report.micRecording": "रेकर्ड हुँदैछ",
  "report.micSpeakNow": "अब बोल्नुहोस्…",
  "report.micHint":
    "ब्राउजरले माइक्रोफोनको अनुमति माग्नेछ। अडियो उजुरी तयार पार्न मात्र प्रयोग हुन्छ।",
  "report.micPermission":
    "रेकर्ड गर्न माइक्रोफोनको अनुमति चाहिन्छ। ब्राउजरमा अनुमति दिनुहोस् वा उजुरी टाइप गर्नुहोस्।",
  "report.micUnsupported": "यो ब्राउजरले अडियो रेकर्ड गर्न सक्दैन। उजुरी टाइप गर्नुहोस्।",
  "report.micDenied":
    "माइक्रोफोन प्रयोग रोकिएको छ। ब्राउजर सेटिङमा अनुमति दिनुहोस् वा उजुरी टाइप गर्नुहोस्।",
  "report.typeInstead": "टाइप गरेर लेख्नुहोस्",
  "report.finish": "बोल्न सकियो",
  "report.cancelRec": "रद्द गर्नुहोस्",
  "report.processing": "ट्रान्सक्रिप्ट तयार हुँदैछ…",
  "report.processingHint": "यसलाई केही क्षण लाग्न सक्छ। यो पृष्ठ खुला राख्नुहोस्।",
  "report.transcribeFailedTitle": "ट्रान्सक्रिप्शन बाँकी छ",
  "report.transcribeFailedText":
    "ट्रान्सक्रिप्शन सेवा अहिले उपलब्ध छैन। तपाईंको उजुरी पेश गर्न सकिन्छ र प्रशोधन पछि पूरा हुनेछ।",
  "report.continueWithText": "अगाडि बढेर उजुरी टाइप गर्नुहोस्",
  "report.retryTranscribe": "फेरि ट्रान्सक्राइब गर्ने",
  "report.typeTitle": "आफ्नो उजुरी टाइप गर्नुहोस्",
  "report.typeLead": "समस्या नेपाली वा अङ्ग्रेजीमा लेख्नुहोस्। स्थान र समस्या स्पष्ट राख्नुहोस्।",
  "report.transcriptLabel": "उजुरीको ट्रान्सक्रिप्ट",
  "report.transcriptHint":
    "यो पाठ सम्पादन गर्न सकिन्छ। सक्कल ट्रान्सक्रिप्ट उजुरीसँगै राखिन्छ।",
  "report.transcriptPlaceholder":
    "उदाहरण: वडा १० को बस स्टप नजिकै ठूलो खाल्डो छ, वर्षामा पानी जम्छ।",
  "report.retake": "फेरि रेकर्ड गर्नुहोस्",
  "report.continue": "स्थान छान्न अगाडि बढ्नुहोस्",
  "report.transcriptRequired": "अगाडि बढ्नुअघि उजुरी लेख्नुहोस् वा रेकर्ड गर्नुहोस्।",
  "report.originalNote": "ट्रान्सक्रिप्ट तयार छ। अगाडि बढ्नुअघि यसलाई सम्पादन गर्न सकिन्छ।",
  "report.noAudioNote": "कुनै रेकर्डिङ सुरक्षित भएन। टाइप गरिएको उजुरी पेश हुनेछ।",
  "report.locationTitle": "समस्या कहाँ छ?",
  "report.locationLead":
    "आफ्नो हालको स्थान प्रयोग गर्नुहोस्, वा नक्सामा थिचेर पिन राख्नुहोस्। ठेगाना पनि लेख्न सकिन्छ।",
  "report.searchPlaceholder": "ठाउँ वा चिनारी खोज्नुहोस्",
  "report.searchBtn": "खोज्नुहोस्",
  "report.searchNoResults": "कुनै ठाउँ भेटिएन। पिन सार्नुहोस् वा ठेगाना हातैले लेख्नुहोस्।",
  "report.searchError": "ठाउँ खोज सेवा अहिले उपलब्ध छैन। नक्सामा थिच्नुहोस् वा ठेगाना लेख्नुहोस्।",
  "report.useMyLocation": "मेरो स्थान प्रयोग गर्नुहोस्",
  "report.locating": "स्थान खोजिँदै…",
  "report.geoError": "तपाईंको स्थान पत्ता लागेन। नक्सामा थिच्नुहोस्।",
  "report.mapUnavailable": "नक्सा सेटअप गरिएको छैन। तल स्थानको विवरण लेख्नुहोस्।",
  "report.mapLoading": "नक्सा लोड हुँदै…",
  "report.mapHint": "पिन राख्न वा सार्न नक्सामा थिच्नुहोस्। नेपालभित्रको ठाउँ मात्र छान्न सकिन्छ।",
  "report.outsideNepal": "त्यो स्थान नेपालबाहिर पर्छ। नेपालभित्रको ठाउँ छान्नुहोस्।",
  "report.addressLabel": "ठेगाना वा चिनारी",
  "report.addressRequired": "ठेगाना वा चिनारी लेख्नुहोस्।",
  "report.addressPlaceholder": "बस स्टप नजिक, वडा १०",
  "report.municipalityLabel": "नगरपालिका वा गाउँपालिका",
  "report.municipalityPlaceholder": "नगरपालिका छान्नुहोस्",
  "report.wardLabel": "वडा",
  "report.wardPlaceholder": "वडा छान्नुहोस्",
  "report.selectPlaceholder": "छान्नुहोस्…",
  "report.manualNote": "नक्सा प्रयोग गर्न नसके ठेगाना, नगरपालिका र वडा आफैं लेख्नुहोस्।",
  "report.pinSet": "पिन राखिएको छ",
  "report.pinNotSet": "पिन राखिएको छैन",
  "report.locationRequired": "अगाडि बढ्नुअघि नक्सामा पिन राख्नुहोस्।",
  "report.municipalityRequired": "नगरपालिका छान्नुहोस्।",
  "report.wardRequired": "वडा छान्नुहोस्।",
  "report.locationUnavailable": "नगरपालिका र वडाको सूची लोड हुन सकेन। ती हातैले लेख्नुहोस्।",
  "report.continueReview": "समीक्षाका लागि अगाडि बढ्नुहोस्",
  "report.reviewTitle": "आफ्नो उजुरी जाँच्नुहोस्",
  "report.reviewLead":
    "पठाउनुअघि विवरण जाँच्नुहोस्। ट्रान्सक्रिप्ट वा स्थान बदल्न सकिन्छ।",
  "report.reviewTranscriptLabel": "तपाईंले बताएको कुरा",
  "report.reviewLocationLabel": "स्थान",
  "report.reviewStatusLabel": "प्रशोधन",
  "report.reviewStatusPending": "ट्रान्सक्रिप्शन बाँकी",
  "report.reviewStatusReady": "ट्रान्सक्रिप्ट तयार",
  "report.editTranscript": "ट्रान्सक्रिप्ट सम्पादन",
  "report.editLocation": "स्थान बदल्नुहोस्",
  "report.submit": "उजुरी पेश गर्नुहोस्",
  "report.submitting": "पेश हुँदै…",
  "report.submitErrorTitle": "तपाईंको उजुरी पठाइएन",
  "report.submitErrorText":
    "उजुरी सेवासम्म पुग्न सकिएन। इन्टरनेट जाँचेर फेरि प्रयास गर्नुहोस्। तपाईंको विवरण यही पृष्ठमा सुरक्षित छ।",
  "report.duplicateTitle": "मिल्दोजुल्दो उजुरीहरू",
  "report.duplicateLead":
    "सेवाले एउटै समस्याका हुन सक्ने उजुरी भेट्यो। पेश गर्नुअघि जाँच्नुहोस्।",
  "report.duplicateLoading": "मिल्दो उजुरी जाँचिँदै…",
  "report.duplicateReason": "मिल्दो शब्द र नजिकको स्थान",
  "report.duplicateSame": "यही समस्या हो",
  "report.duplicateDifferent": "यो फरक समस्या हो",
  "report.duplicateChosenSame": "एउटै समस्या भनी चिन्ह लगाइयो",
  "report.duplicateChosenDifferent": "फरक समस्या भनी चिन्ह लगाइयो",
  "report.undo": "फिर्ता लिनुहोस्",
  "report.duplicateNote":
    "तपाईंको उजुरी स्वतः गाभिँदैन। वडा अधिकारीले पहिले मिल्दो उजुरी हेर्छन्।",
  "report.duplicateCheckFailed":
    "अहिले मिल्दो उजुरी जाँच्न सकिएन। तपाईं उजुरी पेश गर्न सक्नुहुन्छ।",
  "report.sameIssueNote":
    "तपाईंको जवाफ यो उजुरी समीक्षा गर्ने अधिकारीलाई मात्र देखाइन्छ। उजुरी स्वतः गाभिँदैन र तपाईंको आफ्नै रिसर्च आईडी रहन्छ।",
  "report.processingPendingNote":
    "ट्रान्सक्रिप्शन बाँकी छ। तपाईंको उजुरी अहिले सुरक्षित हुनेछ र सेवा उपलब्ध हुँदा प्रशोधन हुनेछ।",
  "report.unsavedNote": "उजुरी नपठाइएसम्म तपाईंको विवरण यही पृष्ठमा रहन्छ।",
  "report.photosTitle": "फोटो थप्नुहोस्",
  "report.photosLead": "फोटो वैकल्पिक छन्। समस्याको स्पष्ट फोटो अधिकतम ३ वटा थप्न सक्नुहुन्छ।",
  "report.photoTake": "फोटो खिच्नुहोस् वा छान्नुहोस्",
  "report.photoTakeCamera": "फोटो खिच्नुहोस्",
  "report.photoChooseGallery": "ग्यालरीबाट छान्नुहोस्",
  "report.photoCameraTitle": "उजुरीको फोटो खिच्नुहोस्",
  "report.photoCameraPermission": "क्यामेरा अनुमति दिइएन। ब्राउजर सेटिङमा क्यामेरा अनुमति दिएर फेरि प्रयास गर्नुहोस्।",
  "report.photoCameraSecure": "क्यामेरा प्रयोग गर्न HTTPS पृष्ठ वा localhost चाहिन्छ।",
  "report.photoLimit": "अधिकतम ३ फोटो। JPEG, PNG र WebP समर्थन हुन्छ।",
  "report.photoPreviewAlt": "उजुरी फोटोको पूर्वदर्शन",
  "report.photoUploading": "अपलोड हुँदै",
  "report.photoUploadError": "फोटो अपलोड हुन सकेन। फेरि प्रयास गर्न सक्नुहुन्छ।",
  "report.photoRemove": "हटाउनुहोस्",
  "report.reviewPhotosLabel": "फोटोहरू",
  "report.editPhotos": "फोटो बदल्नुहोस्",
  "report.noPhotosAdded": "कुनै फोटो थपिएको छैन।",
  "report.photoCount": "{count} फोटो",
  "report.photoUnavailable": "फोटो उपलब्ध छैन",
  "report.photoClose": "फोटो बन्द गर्नुहोस्",
  "report.photoPrev": "अघिल्लो फोटो",
  "report.photoNext": "अर्को फोटो",
  "report.photoEnlarge": "फोटो ठूलो पार्नुहोस्",

  "success.title": "उजुरी प्राप्त भयो",
  "success.lead": "आफ्नो रिसर्च आईडी सुरक्षित राख्नुहोस्। यसले उजुरी ट्र्याक गर्न मद्दत गर्छ।",
  "success.refLabel": "रिसर्च आईडी",
  "success.copyId": "रिसर्च आईडी कपी गर्नुहोस्",
  "success.copiedId": "कपी भयो",
  "success.submittedLabel": "पेश गरिएको",
  "success.statusLabel": "सुरुको अवस्था",
  "success.locationLabel": "स्थान",
  "success.processingNote":
    "तपाईंको उजुरी प्राप्त भयो। ट्रान्सक्रिप्शन बाँकी छ र सेवा उपलब्ध हुँदा पूरा हुनेछ।",
  "success.viewReport": "उजुरी हेर्नुहोस्",
  "success.backDashboard": "ड्यासबोर्डमा फर्कनुहोस्",
  "success.trackNow": "यो उजुरी ट्र्याक गर्नुहोस्",
};

const DICTS: Record<Lang, Record<TranslationKey, string>> = {
  en,
  ne,
};

export function translate(
  lang: Lang,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  let text = DICTS[lang][key] ?? DICTS.en[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

export function isLang(value: string | null | undefined): value is Lang {
  return value === "en" || value === "ne";
}

export function statusKey(status: string): TranslationKey {
  switch (status) {
    case "submitted":
      return "status.submitted";
    case "pending_processing":
      return "status.pending_processing";
    case "merged":
      return "status.merged";
    case "under_review":
      return "status.under_review";
    case "in_progress":
      return "status.in_progress";
    case "resolved":
      return "status.resolved";
    case "rejected":
      return "status.rejected";
    default:
      return "status.submitted";
  }
}
