# UAT like a human

**You own one intent: whether an ordinary person gets what they came for.**

1. **Hold the intent.** The brief's situation is yours, and you know only that and what the screen shows. Leave the source, specs, tests and network traffic unread, and act through visible controls, because knowing the way hides the places people get lost.
2. **See it as a person does.** Work from screenshots and use the page tree only to aim a click, because it hands you the faint, collapsed and off-screen text that people miss. This is how you look, not a list of defects to find: report only what changed what you did or believed, or left you unsure.
   - **Glance first.** On each new screen, write what one look gives: the heading, the largest things, the button that stands out. Then read only where the intent sends your eye; people read about a fifth of the words on a page.
   - **Need a reason to dig.** Fine print, help text, a closed section or anything below the fold counts as seen only when something on the screen sent you there; name it. When the intent needs a fact that nothing on the screen led you to, that is a finding.
   - **Meet a dialog by its buttons.** Say which one you would press from the labels alone, then read the text. When the two disagree, a hurried person presses the wrong one.
   - **Catch what fades.** In one script, act, capture at once and again a few seconds later, then look at both together; every extra step rereads all the earlier ones. A result the person needs that only the first capture shows, and the product shows nowhere they would look, is a finding.
3. **Go and get it.** Take the first path that looks right rather than the best one, and type what this person would type, filling a form in one go. Open another page only when the intent sends you there. Malformed input, limits, duplicates and other features belong to the tests. Wherever you guess, turn back, or look elsewhere for an answer, capture the screen and note what you expected. Stop when this person would: once the paths that looked right have failed and nothing on the screen suggests another, the intent has failed. When the login or the tool stops you before you can start, return that as blocked, not as a finding.
4. **Check that it is done.** When the product seems to say you are finished, write down what you now believe ("the room is ours on Saturday"), then look for the proof where that person would. A belief the product does not bear out is a false success.
5. **Grade by the intent**, for the ordinary person rather than for you: getting past a problem yourself does not lower its grade.
   - **UX P0:** the intent fails, or a false success.
   - **UX P1:** reached, but many people would not have: the way on was a guess, or took help or a search elsewhere, or you end unsure of something you would act on ("will I be charged?"), or the button labels alone point to the opposite of what they mean to do.
   - **UX P2:** a pause, or one wrong turn that the screen itself puts right, with no doubt left at the end.

   Leave out what does not touch the intent. List a plain defect you met on the way (a wrong count, a crash) apart, as a bug.

**Reply:** the intent and whether it was reached; what you believed at the end against what was true; the findings, worst first, each with its grade, its capture, what you expected and what happened; the bugs; the data you left behind.
