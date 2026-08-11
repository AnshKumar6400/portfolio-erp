from setuptools import setup, find_packages

with open("requirements.txt") as f:
    install_requires = [line.strip() for line in f if line.strip() and not line.startswith("#")]

setup(
    name="rapidcircuitry_core",
    version="0.1.0",
    description="PCB-specific DocTypes and print formats for Caropet / RAPID CIRCUITRY on ERPNext v15",
    author="Caropet Technologies Private Limited",
    author_email="accounts@rapidcircuitry.com",
    packages=find_packages(),
    zip_safe=False,
    include_package_data=True,
    install_requires=install_requires,
)
