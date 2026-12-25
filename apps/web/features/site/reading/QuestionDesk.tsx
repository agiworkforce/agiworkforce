'use client';

import { useId, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { Fold } from '../components/Fold';
import styles from './faq.module.css';

export interface Question {
  topic: string;
  title: string;
  body: string;
}

export interface Topic {
  id: string;
  name: string;
  /** A piece of the product that stands for the topic; it is a picture. */
  piece: ReactNode;
}

const MIN_LETTERS = 2;

function matches(question: Question, words: readonly string[]): boolean {
  const text = `${question.title} ${question.body}`.toLowerCase();
  return words.every((word) => text.includes(word));
}

/** Every question on one page: a topic is chosen by its picture, or the words are typed. */
export function QuestionDesk({
  questions,
  topics,
  children,
  about,
  after,
}: {
  questions: readonly Question[];
  topics: readonly Topic[];
  children: ReactNode;
  about: ReactNode;
  after: ReactNode;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState<string | null>(null);
  const text = query.trim().toLowerCase();
  const words = text.length >= MIN_LETTERS ? text.split(/\s+/) : [];
  const shown = new Set(
    questions
      .filter((question) => (!topic || question.topic === topic) && matches(question, words))
      .map((question) => question.title),
  );

  return (
    <>
      <section className={`s-wrap ${styles['head']}`} aria-labelledby="agi-faq-title">
        <div className={styles['words']}>
          <div>{children}</div>
          <div>
            <div className={styles['field']}>
              <Search aria-hidden="true" />
              <label className="sr-only" htmlFor={id}>
                Filter the questions
              </label>
              <input
                id={id}
                type="search"
                autoComplete="off"
                spellCheck={false}
                placeholder="Filter the questions"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </div>
        </div>
        <ul className={styles['topics']} role="list" aria-label="Topics">
          {topics.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                aria-pressed={topic === entry.id}
                onClick={() => setTopic(topic === entry.id ? null : entry.id)}
              >
                <span className={styles['piece']} aria-hidden="true">
                  {entry.piece}
                </span>
                <span className={styles['topic']}>
                  <strong>{entry.name}.</strong>{' '}
                  <span>
                    {questions.filter((question) => question.topic === entry.id).length} questions
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <div className={`s-wrap ${styles['desk']}`}>
        <div className={styles['about']}>
          {about}
          <p className={styles['count']} role="status" aria-live="polite">
            {words.length === 0 && !topic
              ? ''
              : shown.size === 0
                ? 'No question here covers that.'
                : `${shown.size} of ${questions.length} questions`}
          </p>
        </div>
        <div className={styles['list']}>
          <div className={styles['sheet']}>
            {questions.map((question) => (
              <div key={question.title} hidden={!shown.has(question.title)}>
                <Fold title={question.title}>
                  <p>{question.body}</p>
                </Fold>
              </div>
            ))}
          </div>
          {after}
        </div>
      </div>
    </>
  );
}
