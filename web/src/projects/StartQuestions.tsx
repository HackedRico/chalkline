import './StartQuestions.css'

const QUESTIONS = [
  {
    question: 'Does my customer need an account or an app?',
    answer:
      'No. They open the link in any browser. On a phone the model stays at the top of the screen with the list under it.',
  },
  {
    question: 'Can my customer change the scope?',
    answer:
      "No. Your link carries a secret key, and only that key can change a line. The customer's link has none, so they can read, ask and agree, and they cannot edit a line.",
  },
  {
    question: 'What happens if I change a line after they agree?',
    answer:
      'Chalkline clears the agreement and asks them again. If the scope changes while they are reading it, their agreement is refused and the page shows them the new scope first.',
  },
  {
    question: 'Does it work outside Maryland?',
    answer:
      "Yes, for any US address. The outline, the height and the side that faces the street come from national records. In Maryland the property record adds the floors, the year built and the living area. Elsewhere Chalkline works the floors out from the building's height and says it did.",
  },
  {
    question: 'How exact is the model?',
    answer:
      'Exact enough that both of you mean the same spot. It is not a survey, and sizes are approximate. When a record is missing, Chalkline estimates the value, and "About this model" on the job page names every estimate and every source.',
  },
  {
    question: 'What about work inside the house?',
    answer:
      'Add a room by its kind and size and pin lines inside it the same way. A kitchen comes with cabinets, a counter, a sink, a range and a fridge, drawn where they usually go. Add photos from your walk through to any line, so the customer sees the stain or the cracked tile next to its pin.',
  },
  {
    question: 'Can we keep a copy?',
    answer:
      'Yes. Either link prints the scope: every line with its mark, its price, its reason and where it is, the questions and answers, and the date the customer agreed.',
  },
  {
    question: 'Is the agreement a contract?',
    answer:
      'No. Chalkline records the scope, the price and when your customer agreed to them. Where your state requires a signed written contract, as Maryland does, you still need one.',
  },
]

export function StartQuestions() {
  return (
    <section id="questions" className="start-band start-questions">
      <div className="start-inner">
        <h2>Questions</h2>
        <div className="start-faq">
          {QUESTIONS.map((item) => (
            <details key={item.question}>
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
