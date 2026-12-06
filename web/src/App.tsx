import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { ProjectsPage, StartPage } from './projects/index.ts'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<StartPage />} />
        <Route path="/p/:projectId" element={<ProjectsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
