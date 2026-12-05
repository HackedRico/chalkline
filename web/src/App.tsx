import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router'
import { BuildingsPage } from './buildings/index.ts'

const pages = [{ path: '/buildings', label: 'Buildings', element: <BuildingsPage /> }]

function App() {
  return (
    <BrowserRouter>
      <nav>
        {pages.map((page) => (
          <NavLink key={page.path} to={page.path}>
            {page.label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        {pages.map((page) => (
          <Route key={page.path} path={page.path} element={page.element} />
        ))}
        <Route path="*" element={<Navigate to={pages[0].path} replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
