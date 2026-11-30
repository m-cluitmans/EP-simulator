// Shared shape of a self-assessment question. Each module defines its own questions
// (cellModuleQuizQuestions, tissueModuleQuizQuestions, arrhythmiaModuleQuizQuestions)
// next to its educational text.
export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: 'basic' | 'intermediate' | 'advanced';
}
