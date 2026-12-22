import type { Client, Job, Service } from './types'

function isRenderedJob(job: Job): boolean {
  return job.status === 'completed' || job.status === 'paid'
}

function sameService(job: Job, service: Service): boolean {
  if (job.service_id === service.id) return true
  return job.client_id === service.client_id && job.service_name.trim().toLowerCase() === service.name.trim().toLowerCase()
}

export function renderedServiceDate(service: Service, jobs: Job[]): string {
  const dates = jobs
    .filter((job) => isRenderedJob(job) && sameService(job, service))
    .map((job) => job.job_date)
    .sort()
  return dates[dates.length - 1] ?? service.service_date
}

export function clientServiceDate(client: Client, services: Service[], jobs: Job[]): string {
  const serviceDates = services
    .filter((service) => service.client_id === client.id || jobs.some((job) => job.service_id === service.id && job.client_id === client.id))
    .map((service) => renderedServiceDate(service, jobs))
  const completedJobDates = jobs
    .filter((job) => job.client_id === client.id && isRenderedJob(job))
    .map((job) => job.job_date)
  const dates = [...serviceDates, ...completedJobDates].filter(Boolean).sort()
  return dates[dates.length - 1] ?? client.client_date
}
